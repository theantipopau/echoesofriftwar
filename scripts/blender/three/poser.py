"""Pose solver and clip library for the shared 65-joint humanoid skeleton.

A pose is a handful of targets (where the hands, feet and blade are) that are
interpolated over time and solved with two-bone IK on every frame. Solving per
frame rather than interpolating joint angles is what keeps feet planted and
gives the sword real arcs.

Space: the armature's own. The character faces -Y, its right side is -X, Z up,
metres. Angles are degrees about those axes: +X leans forward, +Z turns left.
"""

import math

from mathutils import Matrix, Quaternion, Vector

FPS = 30


def euler(x=0, y=0, z=0):
    r = math.radians
    return Matrix.Rotation(r(z), 3, 'Z') @ Matrix.Rotation(r(x), 3, 'X') @ Matrix.Rotation(r(y), 3, 'Y')


def frame(primary, secondary):
    """Orthonormal basis whose first column is `primary`."""
    a = primary.normalized()
    c = a.cross(secondary)
    if c.length < 1e-4:
        c = a.cross(Vector((0.3, 0.5, 0.8)))
    c.normalize()
    return Matrix((a, c.cross(a), c)).transposed()


# The fighting stance every one-shot starts from and returns to.
GUARD = dict(
    root=(0, 0, 0), tumble=(0, 0, 0), pelvis=(0, 0.02, -0.07), pelvis_rot=(4, 0, -22),
    spine=(8, 0, -8), head=(-6, 0, 26),
    rh=(-0.27, -0.30, 1.04), rpole=(-0.7, 0.5, -0.6), blade=(0.25, -0.55, 0.8),
    lh=(0.25, -0.30, 1.14), lpole=(0.7, 0.4, -0.7), bow=(0, 0, 0),
    rf=(-0.15, 0.20, 0.09), rfoot=(0, 0, -38), lf=(0.12, -0.18, 0.09), lfoot=(0, 0, 4),
    # How far the fingers close, and 1 for a hand with nothing in it.
    grip=(1, 0, 0),
    # Where an empty hand's fingers lie, when it rests on something. Left at nothing, they follow the forearm.
    rlie=(0, 0, 0), llie=(0, 0, 0),
)
# A weapon lies aslant in the fist, so that the wrist need not bend to point it.
SLANT = 26
WRIST = 48
# An empty hand hangs in line with its arm. Only a weapon is worth cocking the wrist for.
EMPTY_WRIST = 13
# One that is laid against something bends as far as a wrist will go.
LAID_WRIST = 62


def pose(base=GUARD, **changes):
    return {**base, **changes}


def catmull(p0, p1, p2, p3, t):
    return tuple(
        0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3)
        for a, b, c, d in zip(p0, p1, p2, p3)
    )


def sample(keys, time):
    """Interpolate [(seconds, pose), ...]. Holds at both ends."""
    if time <= keys[0][0]:
        return keys[0][1]
    for i in range(len(keys) - 1):
        (t0, a), (t1, b) = keys[i], keys[i + 1]
        if time <= t1:
            t = (time - t0) / (t1 - t0)
            before = keys[max(0, i - 1)][1]
            after = keys[min(len(keys) - 1, i + 2)][1]
            # Blend spline and smoothstep: arcs through the swing, no overshoot at rests.
            s = t * t * (3 - 2 * t)
            out = {}
            for name in a:
                curve = catmull(before[name], a[name], b[name], after[name], t)
                ease = tuple(x + (y - x) * s for x, y in zip(a[name], b[name]))
                out[name] = tuple(0.5 * (c + e) for c, e in zip(curve, ease))
            return out
    return keys[-1][1]


FINGERS = {'index': -0.25, 'middle': 0.0, 'ring': 0.2, 'pinky': 0.35}
KNUCKLES = {'01': 62, '02': 88, '03': 52}
# Found by search: the pose that lays the thumb round a hilt, over the first finger.
THUMB = {'01': (28, -10, 35), '02': (-23, -1, -3), '03': (-24, -13, -28)}


class Solver:
    def __init__(self, armature):
        self.arm = armature
        self.bones = armature.data.bones
        self.rest = {b.name: b.matrix_local.copy() for b in self.bones}
        self.order = [b.name for b in self.bones]  # parents always come first
        self.parent = {b.name: b.parent.name if b.parent else None for b in self.bones}
        self.previous = {}
        self.twists = {}

    def begin(self):
        self.previous = {}
        self.twists = {}

    def solve(self, p):
        """Return {bone: (quaternion, location)} for one pose."""
        posed, basis = {}, {}

        def place(name, rotation=None, offset=None, world=None):
            """Pose a bone by a rotation about armature axes, or by an absolute matrix."""
            parent = self.parent[name]
            carried = self.rest[name] if parent is None else posed[parent] @ self.rest[parent].inverted() @ self.rest[name]
            if world is not None:
                local = carried.inverted() @ world
            else:
                rest3 = self.rest[name].to_3x3()
                turn = rest3.inverted() @ (rotation or Matrix.Identity(3)) @ rest3
                local = turn.to_4x4()
                if offset is not None:
                    local.translation = rest3.inverted() @ Vector(offset)
            posed[name] = carried @ local
            basis[name] = local

        def aim(name, rest_dir, rest_side, direction, side):
            head = posed_head(name)
            turn = frame(direction, side) @ frame(rest_dir, rest_side).inverted()
            m = (turn @ self.rest[name].to_3x3()).to_4x4()
            m.translation = head
            place(name, world=m)

        def posed_head(name):
            parent = self.parent[name]
            return (posed[parent] @ self.rest[parent].inverted() @ self.rest[name]).translation.copy()

        def limb(upper, lower, end, target, pole, rest_dir, hinge):
            start = posed_head(upper)
            l1 = (self.rest[lower].translation - self.rest[upper].translation).length
            l2 = (self.rest[end].translation - self.rest[lower].translation).length
            reach = target - start
            d = max(abs(l1 - l2) + 0.02, min(reach.length, (l1 + l2) * 0.998))
            forward = reach.normalized()
            pole = pole - forward * pole.dot(forward)
            pole = pole.normalized() if pole.length > 1e-4 else forward.orthogonal()
            cos_a = max(-1, min(1, (l1 * l1 + d * d - l2 * l2) / (2 * l1 * d)))
            u = forward * cos_a + pole * math.sqrt(1 - cos_a * cos_a)
            joint = start + u * l1
            f = (start + forward * d - joint).normalized()
            axis = forward.cross(-pole)
            aim(upper, rest_dir, hinge, u, axis)
            aim(lower, rest_dir, hinge, f, axis)
            return f

        # Spine first; limbs hang off it.
        pivot = Vector((0, 0, 0.55))
        spin = euler(*p['tumble'])
        place('root', rotation=spin, offset=Vector(p['root']) + pivot - spin @ pivot)
        carried = posed['root'] @ self.rest['root'].inverted()
        self_space = carried.to_3x3()

        def point(v):
            return carried @ Vector(v)

        def direction(v):
            return self_space @ Vector(v)

        place('pelvis', rotation=euler(*p['pelvis_rot']), offset=p['pelvis'])
        third = tuple(a / 3 for a in p['spine'])
        for name in ('spine_01', 'spine_02', 'spine_03'):
            place(name, rotation=euler(*third))
        place('neck_01', rotation=euler(*(a * 0.4 for a in p['head'])))
        place('Head', rotation=euler(*(a * 0.6 for a in p['head'])))

        for s, sign in (('r', -1), ('l', 1)):
            place(f'clavicle_{s}')
            out = Vector((sign, 0, 0))
            f = limb(f'upperarm_{s}', f'lowerarm_{s}', f'hand_{s}', point(p[f'{s}h']),
                     direction(p[f'{s}pole']), out, Vector((0, 0, -sign)))
            held = Vector(p['blade'] if s == 'r' else p['bow'])
            if held.length > 0.1:
                slant = math.radians(SLANT * (1 - p['grip'][1])) if s == 'r' else 0
                thumb = Vector((sign * math.sin(slant), -math.cos(slant), 0))
                lie = Vector(p[f'{s}lie'])
                laid = min(1, lie.length)
                along = f.lerp(direction(lie).normalized(), laid) if laid > 0.01 else f
                turn = frame(direction(held), along) @ frame(thumb, out).inverted()
                # A wrist only bends so far: past that, the blade gives way and not the arm.
                fingers = turn @ out
                bend = fingers.angle(f, 0)
                empty = 1 if s == 'l' else max(p['grip'][1], p['grip'][2])
                most = math.radians(WRIST + (EMPTY_WRIST + (LAID_WRIST - EMPTY_WRIST) * laid - WRIST) * empty)
                if bend > most:
                    turn = Matrix.Rotation(bend - most, 3, fingers.cross(f)) @ turn
                hand = turn @ self.rest[f'hand_{s}'].to_3x3()
                # The forearm takes half the turn of the hand, as its two bones do.
                lower = f'lowerarm_{s}'
                carried_hand = (posed[lower] @ self.rest[lower].inverted() @ self.rest[f'hand_{s}']).to_3x3()
                q = (hand @ carried_hand.inverted()).to_quaternion()
                twist = 2 * math.atan2(Vector((q.x, q.y, q.z)).dot(f), q.w)
                last = self.twists.get(s, 0)
                twist += 2 * math.pi * round((last - twist) / (2 * math.pi))
                self.twists[s] = twist
                rolled = (Matrix.Rotation(twist * 0.5, 3, f) @ posed[lower].to_3x3()).to_4x4()
                rolled.translation = posed[lower].translation
                place(lower, world=rolled)
                world = hand.to_4x4()
                world.translation = posed_head(f'hand_{s}')
                place(f'hand_{s}', world=world)
            else:
                place(f'hand_{s}')
            f = limb(f'thigh_{s}', f'calf_{s}', f'foot_{s}', point(p[f'{s}f']),
                     direction(euler(0, 0, p[f'{s}foot'][2]) @ Vector((0, -1, 0))), Vector((0, 0, -1)), Vector((1, 0, 0)))
            foot = (self_space @ euler(*p[f'{s}foot']) @ self.rest[f'foot_{s}'].to_3x3()).to_4x4()
            foot.translation = posed_head(f'foot_{s}')
            place(f'foot_{s}', world=foot)

        curl = p['grip'][0]
        for name in self.order:
            if name in posed:
                continue
            side = -1 if name.endswith('_r') else 1
            finger, _, joint = name.partition('_')
            joint = joint[:2]
            closed = curl if side < 0 or p['grip'][1] > 0.5 else curl * 0.55
            if finger in FINGERS and joint in KNUCKLES:
                # Outer fingers close further, as they do in a resting hand.
                loose = 1 + FINGERS[finger] * (1 - closed)
                place(name, rotation=euler(0, side * KNUCKLES[joint] * closed * loose, 0))
            elif finger == 'thumb' and joint in THUMB:
                x, y, z = THUMB[joint]
                place(name, rotation=euler(x * closed, side * y * closed, side * z * closed))
            else:
                place(name)

        result = {}
        for name, local in basis.items():
            q = local.to_quaternion()
            last = self.previous.get(name)
            if last is not None and last.dot(q) < 0:
                q = -q
            self.previous[name] = q
            result[name] = (q, local.translation.copy())
        return result


# --- clips ------------------------------------------------------------------


def periodic(keys, u):
    """A smooth closed curve through [(when, (values))], when in 0..1."""
    u %= 1
    n = len(keys)
    k = max(i for i in range(n) if keys[i][0] <= u)

    def key(i):
        t, v = keys[i % n]
        return t + i // n, v
    (ta, a), (t0, b), (t1, c), (td, d) = key(k - 1), key(k), key(k + 1), key(k + 2)
    h, t = t1 - t0, (u - t0) / (t1 - t0)
    out = []
    for p, q, r, w in zip(a, b, c, d):
        m0, m1 = (r - p) / (t1 - ta) * h, (w - q) / (td - t0) * h
        out.append((2 * t ** 3 - 3 * t * t + 1) * q + (t ** 3 - 2 * t * t + t) * m0 + (3 * t * t - 2 * t ** 3) * r + (t ** 3 - t * t) * m1)
    return out


# One foot through a cycle, from the moment it lands: (forward, height of the ankle, pitch of the toe downward).
# While it is on the ground it moves back at one speed, so that it never slides.
WALK_FOOT = [(0.00, (-0.38, 0.12, -20)), (0.08, (-0.28, 0.09, 0)), (0.30, (-0.003, 0.09, 0)), (0.48, (0.223, 0.115, 14)), (0.62, (0.40, 0.20, 46)),
             (0.74, (0.24, 0.24, 42)), (0.86, (-0.16, 0.17, 6)), (0.95, (-0.38, 0.14, -18))]
RUN_FOOT = [(0.00, (-0.36, 0.11, -8)), (0.06, (-0.157, 0.09, 0)), (0.16, (0.183, 0.10, 8)), (0.28, (0.59, 0.24, 52)), (0.40, (0.66, 0.44, 78)),
            (0.53, (0.34, 0.58, 72)), (0.67, (-0.10, 0.48, 38)), (0.80, (-0.42, 0.30, 6)), (0.91, (-0.47, 0.17, -10))]


def gait(phase, run, armed):
    """One moment of a walk or a run, with the arms free or a weapon drawn. The left foot lands at phase 0."""
    turn = 2 * math.pi
    feet = RUN_FOOT if run else WALK_FOOT
    ly, lz, lp = periodic(feet, phase)
    ry, rz, rp = periodic(feet, phase + 0.5)
    swing = math.cos(phase * turn + (0.25 if run else 0))        # +1 when the left leg is ahead
    late = math.cos(phase * turn - 0.45)                         # hands and head trail the hips
    stance = math.cos((phase - (0.13 if run else 0.28)) * turn)  # +1 with the weight on the left
    dip = math.cos((phase - (0.12 if run else 0.05)) * 2 * turn)
    out = 0.075 if run else 0.085
    p = dict(
        pelvis=(stance * (0.012 if run else 0.022), 0, (-0.085 - 0.034 * dip) if run else (-0.035 - 0.014 * dip)),
        pelvis_rot=(5 if run else 1, (-3.5 if run else -3) * stance, (-9 if run else -5) * swing),
        rf=(-out, ry, rz), rfoot=(rp, 0, -6), lf=(out, ly, lz), lfoot=(lp, 0, 6),
    )
    twist = (20 if run else 9) * late
    if armed:
        twist *= 0.6
    p.update(spine=((9 if run else 2.5) - 1.5 * dip, (4 if run else 3) * stance, twist), head=(-8 if run else -2, 0, -twist * 0.55 + (9 if run else 5) * swing * 0.4))
    if run:  # elbows bent, loose fists from behind the hip to the breastbone, and the chest driving over the front foot
        f, b = 0.5 + 0.5 * late, 0.5 - 0.5 * late
        p.update(spine=(13 - 2.0 * dip, 5 * stance, twist * 1.15), head=(-11 + 1.5 * dip, -2 * stance, -twist * 0.62 + 3.6 * swing),
                 rh=(-0.33 + 0.14 * f, 0.12 - 0.44 * f, 0.98 + 0.22 * f), rpole=(-0.34, 1.0, -0.10), blade=(0.22, 0.30 - 0.75 * f, 0.90),
                 lh=(0.33 - 0.14 * b, 0.12 - 0.44 * b, 0.98 + 0.22 * b), lpole=(0.34, 1.0, -0.10), bow=(-0.22, 0.30 - 0.75 * b, 0.90), grip=(1, 1, 0))
    else:    # hanging, and swinging from the shoulder
        p.update(rh=(-0.265, -0.055 - 0.19 * late, 0.90 + 0.045 * max(0, late)), rpole=(-0.30, 0.9, 0), blade=(0.10, -0.86, -0.40),
                 lh=(0.265, -0.055 + 0.19 * late, 0.90 + 0.045 * max(0, -late)), lpole=(0.30, 0.9, 0), bow=(-0.10, -0.86, -0.40), grip=(0.55, 1, 0))
    if armed and run:  # the blade rides upright ahead of the shoulder, and hardly pumps
        p.update(rh=(-0.30, -0.27 - 0.06 * late, 1.08 + 0.02 * dip), rpole=(-0.55, 0.8, -0.5), blade=(-0.12, -0.34 - 0.06 * late, 0.93), grip=(1, 0, 0))
    elif armed:        # carried low, point ahead and down
        p.update(rh=(-0.30, -0.12 - 0.05 * late, 0.95), rpole=(-0.45, 0.9, 0), blade=(-0.10, -0.93, -0.12 + 0.04 * dip), grip=(1, 0, 0),
                 lh=(0.29, -0.10 + 0.13 * late, 0.95), lpole=(0.4, 0.9, 0))
    if armed == 'pole':  # a spear or a staff, upright and planted with each other step
        p.update(rh=(-0.31, -0.26 - 0.10 * late, 1.12), rpole=(-0.7, 0.6, -0.4), blade=(-0.03, 0.10 - 0.10 * late, 1), grip=(1, 0, 0))
    return pose(**p)


def loop(duration, fn):
    count = round(duration * FPS)
    return duration, [(i / FPS, fn(i / count)) for i in range(count + 1)]


def idle(phase):
    a = math.sin(phase * 2 * math.pi)
    b = math.sin(phase * 2 * math.pi - 0.9)
    return pose(
        pelvis=(0.008 * b, 0.02, -0.07 + 0.009 * a), spine=(8 - 1.6 * a, 0, -8 + 1.2 * b),
        head=(-6 + 1.2 * b, 0, 26 - 2 * b), rh=(-0.27, -0.30, 1.04 + 0.014 * b),
        lh=(0.25, -0.30, 1.14 + 0.018 * a), blade=(0.25 + 0.03 * a, -0.55, 0.8),
    )


STEP = dict(lf=(0.10, -0.42, 0.09), lfoot=(0, 0, 0), rf=(-0.14, 0.24, 0.09), rfoot=(18, 0, -30))

ATTACK_1 = [  # forehand: high right to low left
    (0.00, GUARD),
    (0.13, pose(pelvis=(-0.03, 0.05, -0.10), pelvis_rot=(2, 0, -48), spine=(4, 0, -44), head=(-4, 0, 78),
                rh=(-0.48, 0.16, 1.46), blade=(-0.35, 0.75, 0.55), lh=(0.12, -0.42, 1.22))),
    (0.20, pose(**STEP, pelvis=(0, -0.10, -0.13), pelvis_rot=(10, 0, 2), spine=(16, 0, 14), head=(-12, 0, 0),
                rh=(-0.20, -0.62, 1.24), blade=(-0.62, -0.78, 0.05), lh=(0.34, -0.05, 1.10))),
    (0.26, pose(**STEP, pelvis=(0.02, -0.13, -0.14), pelvis_rot=(12, 0, 24), spine=(18, 0, 42), head=(-12, 0, -34),
                rh=(0.24, -0.52, 0.98), rpole=(-0.6, -0.1, 0.6), blade=(0.88, -0.35, -0.28), lh=(0.40, 0.14, 1.04))),
    (0.36, pose(**STEP, pelvis=(0.02, -0.12, -0.14), pelvis_rot=(12, 0, 30), spine=(16, 0, 50), head=(-12, 0, -44),
                rh=(0.33, -0.38, 0.94), rpole=(-0.6, -0.1, 0.6), blade=(0.80, 0.50, -0.32), lh=(0.40, 0.18, 1.02))),
    (0.62, GUARD),
]

ATTACK_2 = [  # backhand: low left to high right
    (0.00, pose(**STEP, pelvis=(0.02, -0.12, -0.14), pelvis_rot=(12, 0, 30), spine=(16, 0, 50), head=(-12, 0, -44),
                rh=(0.33, -0.38, 0.94), rpole=(-0.6, -0.1, 0.6), blade=(0.80, 0.50, -0.32), lh=(0.40, 0.18, 1.02))),
    (0.10, pose(**STEP, pelvis=(0.03, -0.08, -0.17), pelvis_rot=(10, 0, 34), spine=(14, 0, 56), head=(-12, 0, -52),
                rh=(0.34, -0.26, 1.00), rpole=(-0.6, -0.1, 0.6), blade=(0.62, 0.76, -0.12), lh=(0.36, 0.20, 1.06))),
    (0.18, pose(pelvis=(0, -0.10, -0.11), pelvis_rot=(8, 0, -4), spine=(8, 0, -6), head=(-8, 0, 8),
                rf=(-0.14, -0.34, 0.09), rfoot=(0, 0, -8), lf=(0.13, 0.20, 0.09), lfoot=(14, 0, 24),
                rh=(-0.10, -0.62, 1.22), blade=(0.35, -0.93, 0.08), lh=(0.34, 0.02, 1.12))),
    (0.24, pose(pelvis=(-0.02, -0.12, -0.10), pelvis_rot=(4, 0, -36), spine=(2, 0, -40), head=(-6, 0, 64),
                rf=(-0.14, -0.34, 0.09), rfoot=(0, 0, -14), lf=(0.13, 0.20, 0.09), lfoot=(16, 0, 20),
                rh=(-0.60, -0.26, 1.40), blade=(-0.94, -0.10, 0.32), lh=(0.30, -0.20, 1.10))),
    (0.34, pose(pelvis=(-0.02, -0.11, -0.10), pelvis_rot=(3, 0, -44), spine=(0, 0, -48), head=(-6, 0, 78),
                rf=(-0.14, -0.34, 0.09), rfoot=(0, 0, -14), lf=(0.13, 0.20, 0.09), lfoot=(16, 0, 20),
                rh=(-0.62, -0.04, 1.44), blade=(-0.62, 0.66, 0.42), lh=(0.28, -0.24, 1.10))),
    (0.62, GUARD),
]

ATTACK_3 = [  # leaping overhead: the finisher
    (0.00, GUARD),
    (0.20, pose(pelvis=(0, 0.05, -0.16), pelvis_rot=(-6, 0, -12), spine=(-16, 0, -10), head=(12, 0, 18),
                rh=(-0.12, 0.10, 1.88), rpole=(-0.9, -0.3, 0.2), blade=(0.05, 0.86, 0.40),
                lh=(0.30, -0.34, 1.30))),
    (0.29, pose(root=(0, 0, 0.20), pelvis=(0, -0.04, -0.06), pelvis_rot=(4, 0, -4), spine=(-10, 0, 0), head=(4, 0, 4),
                rf=(-0.13, 0.16, 0.22), rfoot=(38, 0, -10), lf=(0.12, -0.26, 0.26), lfoot=(-8, 0, 0),
                rh=(-0.08, -0.12, 1.94), rpole=(-0.9, -0.3, 0.2), blade=(0, 0.30, 0.95),
                lh=(0.30, -0.34, 1.30))),
    (0.37, pose(pelvis=(0, -0.14, -0.27), pelvis_rot=(24, 0, 2), spine=(34, 0, 4), head=(-34, 0, 0),
                rf=(-0.16, 0.26, 0.10), rfoot=(30, 0, -14), lf=(0.13, -0.40, 0.09), lfoot=(0, 0, 4),
                rh=(-0.05, -0.68, 0.80), rpole=(-0.8, 0, 0.4), blade=(0, -0.88, -0.47),
                lh=(0.42, -0.20, 0.95))),
    (0.56, pose(pelvis=(0, -0.14, -0.30), pelvis_rot=(26, 0, 2), spine=(36, 0, 4), head=(-36, 0, 0),
                rf=(-0.16, 0.26, 0.10), rfoot=(30, 0, -14), lf=(0.13, -0.40, 0.09), lfoot=(0, 0, 4),
                rh=(-0.05, -0.66, 0.74), rpole=(-0.8, 0, 0.4), blade=(0, -0.86, -0.51),
                lh=(0.42, -0.20, 0.95))),
    (0.92, GUARD),
]

TUCK = dict(rf=(-0.10, -0.12, 0.52), rfoot=(20, 0, 0), lf=(0.10, -0.16, 0.50), lfoot=(20, 0, 0),
            pelvis=(0, 0.10, -0.42), pelvis_rot=(30, 0, 0), spine=(62, 0, 0), head=(34, 0, 0),
            rh=(-0.24, -0.34, 0.62), blade=(-0.70, -0.30, 0.10), lh=(0.24, -0.34, 0.62))
DODGE = [
    (0.00, pose(pelvis=(0, -0.05, -0.20), pelvis_rot=(24, 0, 0), spine=(30, 0, 0), head=(0, 0, 0))),
    (0.10, pose(**TUCK, tumble=(60, 0, 0), root=(0, 0, -0.10))),
    (0.22, pose(**TUCK, tumble=(190, 0, 0), root=(0, 0, -0.16))),
    (0.34, pose(**TUCK, tumble=(320, 0, 0), root=(0, 0, -0.08))),
    (0.42, pose(tumble=(360, 0, 0), pelvis=(0, -0.05, -0.30), pelvis_rot=(20, 0, -10), spine=(24, 0, 0), head=(-20, 0, 8))),
    (0.56, pose(tumble=(360, 0, 0))),
]

HIT = [
    (0.00, GUARD),
    (0.06, pose(pelvis=(0, 0.13, -0.12), pelvis_rot=(-10, 0, -30), spine=(-24, 6, -22), head=(20, 8, 30),
                rh=(-0.44, -0.12, 1.06), blade=(-0.35, -0.60, 0.65), lh=(0.42, -0.10, 1.20))),
    (0.40, GUARD),
]

DOWN = pose(root=(0, 0.42, -0.38), tumble=(-88, 0, 0), pelvis=(0, 0, 0), pelvis_rot=(0, 0, 0), spine=(-4, 0, 8),
            head=(-6, 0, 24), rh=(-0.62, 0.02, 1.16), rpole=(-0.4, 0.2, -1), blade=(-0.5, -0.1, 0.85),
            lh=(0.56, 0.0, 1.05), lpole=(0.4, 0.2, -1), rf=(-0.20, -0.04, 0.10), rfoot=(30, 0, -34),
            lf=(0.14, -0.22, 0.22), lfoot=(20, 0, 30), grip=(0.5, 0, 0))
DEATH = [
    (0.00, GUARD),
    (0.12, pose(pelvis=(0, 0.14, -0.16), pelvis_rot=(-12, 0, -20), spine=(-28, 0, -10), head=(26, 0, 10),
                rh=(-0.46, -0.10, 1.12), lh=(0.44, -0.12, 1.24))),
    (0.34, pose(DOWN, tumble=(-34, 0, 0), root=(0, 0.20, -0.16), rh=(-0.52, -0.30, 1.40), lh=(0.50, -0.34, 1.42))),
    (0.58, pose(DOWN)),
    (0.68, pose(DOWN, root=(0, 0.42, -0.34), tumble=(-84, 0, 0))),
    (0.80, pose(DOWN)),
    (1.20, pose(DOWN)),
]

INTERACT = [
    (0.00, GUARD),
    (0.28, pose(pelvis=(0, -0.04, -0.12), spine=(20, 0, -16), head=(-8, 0, 20), lh=(0.12, -0.60, 1.20))),
    (0.55, pose(pelvis=(0, -0.04, -0.12), spine=(20, 0, -14), head=(-8, 0, 18), lh=(0.10, -0.60, 1.10))),
    (0.85, GUARD),
]

CAST = [  # off-hand thrust that throws a spell
    (0.00, GUARD),
    (0.22, pose(pelvis=(0, 0.06, -0.12), pelvis_rot=(0, 0, 14), spine=(-6, 0, 40), head=(-2, 0, -44),
                lh=(0.42, 0.10, 1.26), lpole=(0.6, 0.6, -0.4), rh=(-0.34, -0.26, 1.00))),
    (0.32, pose(**STEP, pelvis=(0, -0.10, -0.14), pelvis_rot=(10, 0, -24), spine=(12, 0, -26), head=(-12, 0, 44),
                lh=(0.10, -0.64, 1.36), lpole=(0.8, 0, -0.5), rh=(-0.46, 0.08, 1.02), blade=(-0.5, 0.5, 0.4))),
    (0.48, pose(**STEP, pelvis=(0, -0.10, -0.14), pelvis_rot=(10, 0, -24), spine=(12, 0, -26), head=(-12, 0, 44),
                lh=(0.10, -0.62, 1.35), lpole=(0.8, 0, -0.5), rh=(-0.46, 0.08, 1.02), blade=(-0.5, 0.5, 0.4))),
    (0.75, GUARD),
]

AIM = pose(pelvis_rot=(0, 0, -62), spine=(0, 0, -14), head=(0, 0, 72), lh=(0.06, -0.66, 1.42), lpole=(0.6, 0, -0.8),
           bow=(0, 0, 1), rh=(-0.10, -0.40, 1.42), rpole=(-0.8, 0.5, 0.1), blade=(0, 0, 0), grip=(0.8, 0, 0))
SHOOT = [
    (0.00, AIM),
    (0.55, pose(AIM, rh=(-0.17, 0.02, 1.46), spine=(0, 0, -20), head=(0, 0, 78))),
    (0.80, pose(AIM, rh=(-0.18, 0.03, 1.46), spine=(0, 0, -20), head=(0, 0, 78))),
    (0.86, pose(AIM, rh=(-0.30, 0.18, 1.44), spine=(-2, 0, -26), head=(0, 0, 82))),
    (1.20, AIM),
]

# --- everyday life: nobody stands about in a fighting stance --------------------

REST = pose(
    pelvis=(0, 0.01, -0.02), pelvis_rot=(0, 0, 0), spine=(2, 0, 0), head=(0, 0, 0),
    rh=(-0.27, -0.05, 0.89), rpole=(-0.5, 0.9, 0), blade=(0.12, -0.80, -0.55),
    lh=(0.27, -0.05, 0.89), lpole=(0.5, 0.9, 0), bow=(-0.12, -0.80, -0.55),
    rf=(-0.13, 0.05, 0.09), rfoot=(0, 0, -16), lf=(0.11, -0.05, 0.09), lfoot=(0, 0, 10), grip=(0.7, 0, 0),
)


def rest(**changes):
    return {**REST, **changes}


def stand(phase):
    """Breathe, shift the weight across, and look about."""
    a, b = math.sin(phase * 4 * math.pi), math.sin(phase * 2 * math.pi)
    return rest(
        pelvis=(0.022 * b, 0.01, -0.022 + 0.004 * a), pelvis_rot=(0, 1.6 * b, 2 * b), spine=(2 - 1.3 * a, -2.2 * b, -2 * b),
        head=(1.0 * a, 0, 9 * math.sin(phase * 2 * math.pi + 1.1)),
        rh=(-0.27 + 0.010 * b, -0.05, 0.89 + 0.006 * a), lh=(0.27 + 0.010 * b, -0.05, 0.89 + 0.006 * a))


UP = dict(blade=(0.15, -0.25, 0.95), rpole=(-0.7, 0.4, -0.7), grip=(0.55, 0, 1))
UP_L = dict(bow=(-0.15, -0.25, 0.95), lpole=(0.7, 0.4, -0.7))
TALK_1 = [
    (0.00, REST),
    (0.35, rest(**UP, rh=(-0.24, -0.36, 1.16), spine=(4, 0, 6), head=(4, 0, -4))),
    (0.70, rest(**UP, rh=(-0.38, -0.40, 1.10), spine=(3, 0, -6), head=(-3, 0, 6))),
    (1.10, rest(**UP, rh=(-0.22, -0.42, 1.20), spine=(5, 0, 5), head=(6, 0, -3))),
    (1.50, rest(**UP, rh=(-0.36, -0.36, 1.08), spine=(3, 0, -4), head=(0, 0, 4))),
    (2.10, REST),
]
TALK_2 = [
    (0.00, REST),
    (0.45, rest(**UP, **UP_L, rh=(-0.22, -0.34, 1.10), lh=(0.22, -0.34, 1.10), head=(3, 0, 0))),
    (0.85, rest(**UP, **UP_L, rh=(-0.42, -0.34, 1.12), lh=(0.42, -0.34, 1.12), head=(-4, 4, 0), spine=(0, 0, 0))),
    (1.40, rest(**UP, **UP_L, rh=(-0.40, -0.32, 1.08), lh=(0.40, -0.32, 1.08), head=(2, -4, 0))),
    (2.00, REST),
]
WAVE = [
    (0.00, REST),
    (0.30, rest(**UP, rh=(-0.40, -0.18, 1.72), head=(-4, 4, 0))),
    (0.50, rest(**UP, rh=(-0.54, -0.16, 1.70), head=(-4, 4, 0))),
    (0.70, rest(**UP, rh=(-0.36, -0.18, 1.74), head=(-4, 4, 0))),
    (0.90, rest(**UP, rh=(-0.54, -0.16, 1.70), head=(-4, 4, 0))),
    (1.10, rest(**UP, rh=(-0.40, -0.18, 1.72), head=(-2, 2, 0))),
    (1.50, REST),
]
NOD = [
    (0.00, REST), (0.20, rest(head=(16, 0, 0), spine=(5, 0, 0))), (0.40, rest(head=(-3, 0, 0))),
    (0.60, rest(head=(13, 0, 0), spine=(4, 0, 0))), (0.95, REST),
]
SHRUG = [
    (0.00, REST),
    (0.35, rest(**UP, **UP_L, rh=(-0.44, -0.26, 1.18), lh=(0.44, -0.26, 1.18), head=(2, 10, 0), pelvis=(0, 0.01, -0.01))),
    (0.80, rest(**UP, **UP_L, rh=(-0.45, -0.26, 1.16), lh=(0.45, -0.26, 1.16), head=(4, -8, 8))),
    (1.30, REST),
]
POINT = [
    (0.00, REST),
    (0.35, rest(rh=(-0.34, -0.56, 1.44), rpole=(-0.8, 0.2, -0.5), blade=(0.0, -0.4, 0.9), spine=(3, 0, 14), head=(0, 0, -8), pelvis_rot=(0, 0, 6))),
    (1.10, rest(rh=(-0.35, -0.57, 1.45), rpole=(-0.8, 0.2, -0.5), blade=(0.0, -0.4, 0.9), spine=(3, 0, 14), head=(0, 0, 12), pelvis_rot=(0, 0, 6))),
    (1.55, REST),
]
CHEER = [
    (0.00, REST),
    (0.25, rest(pelvis=(0, 0, -0.10), rh=(-0.34, -0.22, 1.20), blade=(0, -0.3, 0.95), lh=(0.34, -0.22, 1.20))),
    (0.45, rest(root=(0, 0, 0.10), rh=(-0.30, -0.10, 2.00), blade=(0, -0.1, 1), rpole=(-1, 0, 0), lh=(0.30, -0.10, 1.96), lpole=(1, 0, 0), head=(-16, 0, 0), spine=(-6, 0, 0),
                rfoot=(24, 0, -10), lfoot=(24, 0, 10))),
    (0.68, rest(rh=(-0.34, -0.14, 1.86), blade=(0, -0.1, 1), rpole=(-1, 0, 0), lh=(0.34, -0.14, 1.84), lpole=(1, 0, 0), head=(-12, 0, 0))),
    (1.00, rest(rh=(-0.30, -0.10, 1.98), blade=(0, -0.1, 1), rpole=(-1, 0, 0), lh=(0.30, -0.10, 1.95), lpole=(1, 0, 0), head=(-16, 0, 0))),
    (1.50, REST),
]
STOOP = dict(rf=(-0.16, 0.20, 0.09), lf=(0.14, -0.22, 0.09))
HAMMER = [  # at an anvil or a bench, waist high
    (0.00, rest(**STOOP, pelvis=(0, 0, -0.05), spine=(16, 0, 6), head=(14, 0, 0), lh=(0.10, -0.50, 0.98), rh=(-0.12, -0.50, 1.02), blade=(0.10, -0.95, 0.10), rpole=(-0.9, 0.4, 0))),
    (0.32, rest(**STOOP, pelvis=(0, 0.02, -0.03), spine=(6, 0, -14), head=(18, 0, 10), lh=(0.10, -0.50, 0.98), rh=(-0.26, -0.16, 1.62), blade=(0.05, 0.30, 0.95), rpole=(-0.9, 0.2, 0))),
    (0.46, rest(**STOOP, pelvis=(0, 0, -0.06), spine=(18, 0, 8), head=(14, 0, -2), lh=(0.10, -0.50, 0.98), rh=(-0.10, -0.52, 1.00), blade=(0.10, -0.98, 0.02), rpole=(-0.9, 0.4, 0))),
    (0.56, rest(**STOOP, pelvis=(0, 0, -0.05), spine=(16, 0, 5), head=(14, 0, 0), lh=(0.10, -0.50, 0.98), rh=(-0.12, -0.50, 1.10), blade=(0.10, -0.90, 0.25), rpole=(-0.9, 0.4, 0))),
    (1.00, rest(**STOOP, pelvis=(0, 0, -0.05), spine=(16, 0, 6), head=(14, 0, 0), lh=(0.10, -0.50, 0.98), rh=(-0.12, -0.50, 1.02), blade=(0.10, -0.95, 0.10), rpole=(-0.9, 0.4, 0))),
]


def hoe(phase):
    """Hoeing, raking and sweeping: reach, draw back, lift."""
    a = 0.5 - 0.5 * math.cos(phase * 2 * math.pi)
    lift = max(0, math.sin(phase * 2 * math.pi)) * 0.10
    return rest(**STOOP, pelvis=(0, 0.02, -0.07), spine=(24 - 8 * a, 0, -10 + 12 * a), head=(12, 0, 6),
                rh=(-0.16, -0.44 + 0.24 * a, 1.02 + lift), blade=(0.10, -0.66, -0.74), rpole=(-0.9, 0.5, 0),
                lh=(0.10, -0.62 + 0.26 * a, 0.82 + lift), bow=(-0.10, -0.66, -0.74), lpole=(0.9, 0.5, 0))


def haul(phase):
    """Hand over hand on a net or a rope."""
    a, b = math.sin(phase * 2 * math.pi), math.cos(phase * 2 * math.pi)
    return rest(**STOOP, pelvis=(0, 0.05 * b, -0.10), spine=(18 + 7 * b, 0, 12 * a), head=(6, 0, 0),
                rh=(-0.12, -0.46 + 0.18 * a, 0.98 + 0.05 * b), blade=(0.8, -0.3, 0.4), rpole=(-0.9, 0.5, 0),
                lh=(0.12, -0.46 - 0.18 * a, 0.98 - 0.05 * b), bow=(-0.8, -0.3, 0.4), lpole=(0.9, 0.5, 0))


def warm(phase):
    """Hands out to a fire."""
    a = math.sin(phase * 2 * math.pi)
    return rest(pelvis=(0, 0, -0.04), spine=(10 + a, 0, 0), head=(10, 0, 6 * a),
                rh=(-0.13 + 0.02 * a, -0.44, 1.02), blade=(0.95, -0.1, 0.3), rpole=(-0.7, 0.5, -0.5),
                lh=(0.13 + 0.02 * a, -0.44, 1.02), bow=(-0.95, -0.1, 0.3), lpole=(0.7, 0.5, -0.5), grip=(0.1, 1, 0))


def sit(phase):
    """On a bench or a log, half a metre up."""
    a, b = math.sin(phase * 4 * math.pi), math.sin(phase * 2 * math.pi)
    return rest(pelvis=(0, 0.10, -0.46), pelvis_rot=(4, 0, 0), spine=(14 - a, 0, 3 * b), head=(-6 + a, 0, 12 * b),
                rf=(-0.15, -0.38, 0.09), rfoot=(0, 0, -10), lf=(0.16, -0.30, 0.09), lfoot=(0, 0, 12),
                rh=(-0.15, -0.26, 0.66), blade=(0.5, -0.8, -0.2), lh=(0.16, -0.24, 0.66), bow=(-0.5, -0.8, -0.2), grip=(0.3, 0, 0))


def ride(phase):
    """In the saddle: astride, heels down, both hands low on the reins. The horse does the moving."""
    a = math.sin(phase * 2 * math.pi)
    return rest(pelvis=(0, 0.02, -0.02), pelvis_rot=(4, 0, 0), spine=(5 - a, 0, 0), head=(-5 + a, 0, 0),
                rf=(-0.36, -0.17, 0.28), rfoot=(-8, 0, -24), lf=(0.36, -0.17, 0.28), lfoot=(-8, 0, 24),
                rh=(-0.060, -0.36, 1.06 + 0.004 * a), blade=(0.35, -0.35, 0.87), rpole=(-0.7, 0.6, -0.5),
                lh=(0.060, -0.36, 1.06 + 0.004 * a), bow=(-0.35, -0.35, 0.87), lpole=(0.7, 0.6, -0.5), grip=(1, 1, 0))


def pray(phase):
    a = math.sin(phase * 2 * math.pi)
    return rest(spine=(8 + a, 0, 0), head=(20 + a, 0, 0), rh=(-0.035, -0.26, 1.16), blade=(0.15, -0.35, 0.92), rpole=(-0.9, 0.2, -0.4),
                lh=(0.035, -0.26, 1.16), bow=(-0.15, -0.35, 0.92), lpole=(0.9, 0.2, -0.4), grip=(0, 1, 0))


def watch(phase):
    """A sentry: spear or staff upright, weight settled, eyes moving."""
    a, b = math.sin(phase * 4 * math.pi), math.sin(phase * 2 * math.pi)
    return rest(pelvis=(0.010, 0.01, -0.02 + 0.003 * a), spine=(-1 - a * 0.8, 0, 0), head=(-2, 0, 24 * b),
                rh=(-0.34, -0.26, 1.10), blade=(0.0, 0.02, 1.0), rpole=(-0.8, 0.5, -0.4), rf=(-0.17, 0.02, 0.09), lf=(0.17, -0.02, 0.09))


# Small things done while waiting. Each begins and ends at rest.
STRAP = [  # settle the strap on the shoulder
    (0.00, REST),
    (0.45, rest(**UP_L, lh=(0.10, -0.30, 1.30), spine=(4, 0, -5), head=(10, 0, 12))),
    (0.75, rest(bow=(0.35, -0.20, 0.92), lpole=(0.8, 0.3, -0.7), lh=(0.12, -0.24, 1.40), spine=(1, 3, -6), head=(12, 0, 16))),
    (1.05, rest(bow=(0.35, -0.20, 0.92), lpole=(0.8, 0.3, -0.7), lh=(0.14, -0.22, 1.35), spine=(3, -2, -3), head=(6, 0, 8))),
    (1.70, REST),
]
SCAN = [  # shade the eyes and look along the road
    (0.00, REST),
    (0.55, rest(blade=(0.93, -0.30, 0.20), rpole=(-0.9, 0.1, -0.45), grip=(0.15, 0, 1), rh=(-0.12, -0.25, 1.63), spine=(-2, 0, 6), head=(-3, 0, -18))),
    (1.15, rest(blade=(0.93, -0.30, 0.20), rpole=(-0.9, 0.1, -0.45), grip=(0.15, 0, 1), rh=(-0.10, -0.26, 1.64), spine=(-2, 0, -4), head=(-4, 0, 4))),
    (1.85, rest(blade=(0.93, -0.30, 0.20), rpole=(-0.9, 0.1, -0.45), grip=(0.15, 0, 1), rh=(-0.09, -0.25, 1.64), spine=(-1, 0, -14), head=(-3, 0, 24))),
    (2.60, REST),
]
EASE = [  # roll the shoulders back and breathe out
    (0.00, REST),
    (0.50, rest(spine=(8, 0, 0), head=(6, 4, 0), rh=(-0.29, -0.10, 0.93), lh=(0.29, -0.10, 0.93))),
    (1.00, rest(spine=(-7, 0, 0), head=(-8, -6, 0), rh=(-0.34, 0.10, 0.94), lh=(0.34, 0.10, 0.94))),
    (1.45, rest(spine=(-3, 0, 0), head=(-2, -8, 0), rh=(-0.30, 0.03, 0.90), lh=(0.30, 0.03, 0.90))),
    (2.10, REST),
]


THRUST = [  # a spear goes straight in, off the back foot, with both hands behind it
    (0.00, GUARD),
    (0.13, pose(pelvis=(-0.02, 0.08, -0.13), pelvis_rot=(4, 0, -46), spine=(4, 0, -30), head=(-6, 0, 68),
                rh=(-0.36, 0.14, 1.10), rpole=(-0.8, 0.5, -0.2), blade=(0.14, -0.98, 0.10), lh=(0.05, -0.42, 1.18))),
    (0.21, pose(**STEP, pelvis=(0, -0.13, -0.16), pelvis_rot=(12, 0, 4), spine=(20, 0, 16), head=(-18, 0, -12),
                rh=(-0.12, -0.60, 1.18), rpole=(-0.8, 0.2, -0.4), blade=(0.05, -1.0, 0.02), lh=(0.10, -0.66, 1.20))),
    (0.32, pose(**STEP, pelvis=(0, -0.14, -0.17), pelvis_rot=(13, 0, 8), spine=(21, 0, 20), head=(-18, 0, -18),
                rh=(-0.09, -0.64, 1.17), rpole=(-0.8, 0.2, -0.4), blade=(0.05, -1.0, 0.0), lh=(0.12, -0.66, 1.19))),
    (0.62, GUARD),
]


def block(phase):
    """Behind the weapon: it crosses the body, and the chin is down."""
    a = math.sin(phase * 2 * math.pi)
    return pose(pelvis=(0, 0.05, -0.13 + 0.004 * a), pelvis_rot=(8, 0, -14), spine=(14 - a, 0, -6), head=(2, 0, 18),
                rh=(-0.20, -0.42, 1.24 + 0.006 * a), rpole=(-0.8, 0.2, -0.6), blade=(0.80, -0.16, 0.58),
                lh=(0.20, -0.42, 1.36 + 0.006 * a), lpole=(0.8, 0.2, -0.6))


REEL = [  # the guard is beaten down, and there is nothing in the way
    (0.00, GUARD),
    (0.09, pose(pelvis=(0, 0.16, -0.12), pelvis_rot=(-12, 0, -34), spine=(-26, 8, -30), head=(22, 6, 36),
                rh=(-0.58, 0.10, 1.30), rpole=(-0.6, 0.4, -0.7), blade=(-0.70, 0.40, 0.55), lh=(0.50, -0.06, 1.30))),
    (0.30, pose(pelvis=(0.03, 0.20, -0.20), pelvis_rot=(6, 0, -40), spine=(12, 10, -16), head=(16, 0, 30),
                rf=(-0.20, 0.44, 0.09), rfoot=(0, 0, -40), rh=(-0.50, 0.02, 0.86), blade=(-0.50, -0.50, -0.60), lh=(0.40, -0.20, 0.96))),
    (0.58, pose(pelvis=(0, 0.14, -0.18), pelvis_rot=(10, 0, -30), spine=(20, 4, -12), head=(6, 0, 26),
                rf=(-0.18, 0.34, 0.09), rh=(-0.42, -0.14, 0.88), blade=(-0.20, -0.75, -0.40), lh=(0.34, -0.26, 1.00))),
    (0.95, GUARD),
]
FACE_DOWN = pose(root=(0, -0.40, -0.41), tumble=(87, 0, 0), pelvis=(0, 0, 0), pelvis_rot=(0, 0, 0), spine=(2, 0, -8), head=(-10, 0, 34),
                 rh=(-0.48, 0.00, 1.62), rpole=(-1, 0.1, 0), blade=(-0.3, 0.0, 0.95), lh=(0.42, 0.02, 1.02), lpole=(1, 0.2, 0.1),
                 rf=(-0.18, 0.02, 0.10), rfoot=(62, 0, -20), lf=(0.16, -0.04, 0.24), lfoot=(62, 0, 26), grip=(0.4, 0, 0))
KNEEL = dict(rf=(-0.13, 0.46, 0.14), rfoot=(66, 0, -8), lf=(0.13, 0.42, 0.14), lfoot=(66, 0, 8))
PITCH = [  # to the knees, and then on the face
    (0.00, GUARD),
    (0.14, pose(pelvis=(0, 0.06, -0.20), pelvis_rot=(12, 0, -10), spine=(30, 0, -6), head=(14, 0, 8),
                rh=(-0.32, -0.20, 0.90), lh=(0.10, -0.24, 1.10))),
    (0.40, pose(**KNEEL, pelvis=(0, 0.06, -0.44), pelvis_rot=(4, 0, 0), spine=(16, 4, 0), head=(26, 6, 0),
                rh=(-0.34, -0.10, 0.62), blade=(-0.3, -0.8, -0.4), lh=(0.14, -0.26, 0.90), grip=(0.7, 0, 0))),
    (0.62, pose(**KNEEL, pelvis=(0, 0.04, -0.45), pelvis_rot=(4, 0, 0), spine=(10, 6, 4), head=(30, 8, 0),
                rh=(-0.36, -0.06, 0.60), blade=(-0.3, -0.8, -0.4), lh=(0.24, -0.18, 0.74), grip=(0.5, 0, 0))),
    (0.92, FACE_DOWN),
    (1.00, pose(FACE_DOWN, root=(0, -0.40, -0.385), tumble=(85, 0, 0))),
    (1.10, FACE_DOWN),
    (1.40, FACE_DOWN),
]


def cower(phase):
    """Down small, with both arms over the head, and shaking."""
    a, b = math.sin(phase * 2 * math.pi), math.sin(phase * 22 * math.pi) * 0.006
    return rest(pelvis=(b, 0.10, -0.36 + 0.008 * a), pelvis_rot=(16, 0, 0), spine=(46 + 2 * a, 0, 0), head=(18, 0, 8 * a),
                rf=(-0.17, 0.12, 0.10), rfoot=(14, 0, -16), lf=(0.15, -0.14, 0.09), lfoot=(0, 0, 12),
                rh=(-0.12 + b, -0.46, 1.20), blade=(0.70, 0.25, 0.60), rpole=(-0.8, -0.4, -0.5),
                lh=(0.12 + b, -0.44, 1.22), bow=(-0.70, 0.25, 0.60), lpole=(0.8, -0.4, -0.5), grip=(0.35, 0, 1))


def fold(phase):
    """Arms folded, weight on one hip."""
    a, b = math.sin(phase * 4 * math.pi), math.sin(phase * 2 * math.pi)
    return rest(pelvis=(0.030, 0.02, -0.030 + 0.003 * a), pelvis_rot=(0, 3, 4), spine=(-1 - a, -3, -4), head=(2 + a, 0, 12 * b),
                # Thumbs up and wrists bent, so that each hand lies along the other arm: the right goes under, the left over.
                rh=(0.11, -0.19, 1.19 + 0.005 * a), blade=(0.05, 0.10, 1), rlie=(0.72, 0.68, 0.12), rpole=(-0.9, 0.2, -0.4),
                lh=(-0.07, -0.27, 1.19 + 0.005 * a), bow=(-0.05, 0.10, 1), llie=(-0.80, 0.60, -0.05), lpole=(0.9, 0.2, -0.4), grip=(0.25, 1, 0))


BOW = [
    (0.00, REST),
    (0.50, rest(pelvis=(0, 0.06, -0.03), pelvis_rot=(10, 0, 0), spine=(24, 0, 0), head=(14, 0, 0), **UP, rh=(-0.06, -0.34, 1.02))),
    (0.85, rest(pelvis=(0, 0.06, -0.03), pelvis_rot=(10, 0, 0), spine=(25, 0, 0), head=(14, 0, 0), **UP, rh=(-0.06, -0.34, 1.01))),
    (1.50, REST),
]
LAUGH = [
    (0.00, REST),
    (0.25, rest(spine=(-6, 0, 3), head=(-14, 4, 4), lh=(0.10, -0.25, 1.04), bow=(-0.15, 0.1, 1), llie=(-0.95, 0.30, -0.10))),
    *[(0.42 + 0.14 * i, rest(spine=((8, -3)[i % 2], 2, 3), head=((-4, -12)[i % 2], 4, 6 - 2 * i), pelvis=(0, 0.02, (-0.045, -0.025)[i % 2]),
                             lh=(0.10, -0.25, (1.02, 1.05)[i % 2]), bow=(-0.15, 0.1, 1), llie=(-0.95, 0.30, -0.10))) for i in range(6)],
    (1.70, REST),
]


# name -> (duration, keys, loops, hit window in seconds or None)
CLIPS = {
    'Idle': (*loop(2.4, idle), True, None),
    'Walk': (*loop(1.0, lambda t: gait(t, False, True)), True, None),
    'Run': (*loop(0.7, lambda t: gait(t, True, True)), True, None),
    'March': (*loop(1.0, lambda t: gait(t, False, 'pole')), True, None),
    'Jog': (*loop(0.7, lambda t: gait(t, True, False)), True, None),
    'Stand': (*loop(5.0, stand), True, None),
    'Stroll': (*loop(1.0, lambda t: gait(t, False, False)), True, None),
    'Attack1': (0.62, ATTACK_1, False, (0.16, 0.28)),
    'Attack2': (0.62, ATTACK_2, False, (0.14, 0.26)),
    'Attack3': (0.92, ATTACK_3, False, (0.32, 0.42)),
    'Dodge': (0.56, DODGE, False, None),
    'Hit': (0.40, HIT, False, None),
    'Death': (1.20, DEATH, False, None),
    'Interact': (0.85, INTERACT, False, None),
    'Cast': (0.75, CAST, False, (0.31, 0.33)),
    'Aim': (*loop(2.0, lambda t: pose(AIM, spine=(math.sin(t * 2 * math.pi) * 1.2, 0, -14))), True, None),
    'Shoot': (1.20, SHOOT, False, (0.84, 0.86)),
    'Talk1': (2.10, TALK_1, False, None),
    'Talk2': (2.00, TALK_2, False, None),
    'Wave': (1.50, WAVE, False, None),
    'Nod': (0.95, NOD, False, None),
    'Shrug': (1.30, SHRUG, False, None),
    'Point': (1.55, POINT, False, None),
    'Cheer': (1.50, CHEER, False, None),
    'Strap': (1.70, STRAP, False, None),
    'Scan': (2.60, SCAN, False, None),
    'Ease': (2.10, EASE, False, None),
    'Hammer': (1.00, HAMMER, True, None),
    'Hoe': (*loop(1.8, hoe), True, None),
    'Haul': (*loop(1.6, haul), True, None),
    'Warm': (*loop(3.0, warm), True, None),
    'Sit': (*loop(5.0, sit), True, None),
    'Ride': (*loop(4.0, ride), True, None),
    'Pray': (*loop(4.0, pray), True, None),
    'Watch': (*loop(6.0, watch), True, None),
    'Thrust': (0.62, THRUST, False, (0.16, 0.28)),
    'Block': (*loop(1.6, block), True, None),
    'Reel': (0.95, REEL, False, None),
    'Death2': (1.40, PITCH, False, None),
    'Cower': (*loop(2.0, cower), True, None),
    'Fold': (*loop(6.0, fold), True, None),
    'Bow': (1.50, BOW, False, None),
    'Laugh': (1.70, LAUGH, False, None),
}


def bake(armature):
    """Create one NLA track per clip on `armature`. Returns the clip manifest."""
    solver = Solver(armature)
    armature.animation_data_create()
    for bone in armature.pose.bones:
        bone.rotation_mode = 'QUATERNION'
    manifest = {}
    import bpy
    for name, (duration, keys, loops, window) in CLIPS.items():
        action = bpy.data.actions.new(name)
        armature.animation_data.action = action
        solver.begin()
        count = round(duration * FPS)
        for i in range(count + 1):
            for bone, (q, loc) in solver.solve(sample(keys, i / FPS)).items():
                pb = armature.pose.bones[bone]
                pb.rotation_quaternion = q
                pb.keyframe_insert('rotation_quaternion', frame=i)
                if bone in ('root', 'pelvis'):
                    pb.location = loc
                    pb.keyframe_insert('location', frame=i)
        armature.animation_data.action = None
        track = armature.animation_data.nla_tracks.new()
        track.name = name
        track.strips.new(name, 0, action)
        track.mute = True
        manifest[name] = {'duration': round(count / FPS, 4), 'loop': loops, 'hit': list(window) if window else None}
    return manifest
