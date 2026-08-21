"""Dental arch layout.

The arch is not an ellipse. A real arch curves sharply through the anterior
segment and then runs almost straight back through the premolars and molars,
so the curve here is built by integrating a heading angle that eases towards
a posterior asymptote. Teeth are then seated along it by arc length using
their own mesiodistal widths, which is how an arch actually closes up.
"""

import math

from tooth_geometry import spec_for

# Heading asymptote and easing constant per arch, tuned so the resulting
# intercanine and intermolar widths land on published averages.
ARCH_PARAMS = {
    "upper": dict(psi_max=math.radians(94.5), ease=21.5, spread=1.08),
    "lower": dict(psi_max=math.radians(93.5), ease=18.5, spread=1.08),
}

QUADRANT_ORDER = {
    "upper": ([18, 17, 16, 15, 14, 13, 12, 11], [21, 22, 23, 24, 25, 26, 27, 28]),
    "lower": ([48, 47, 46, 45, 44, 43, 42, 41], [31, 32, 33, 34, 35, 36, 37, 38]),
}

OCCLUSAL_GAP = 0.5      # posterior clearance between the arches
CURVE_OF_SPEE = 0.00055  # mm of drop per mm^2 of arc length
OVERJET = 1.3           # maxillary arch sits this far labially of the mandibular
OVERBITE = 2.0          # how far upper incisors overlap the lower ones vertically
OVERBITE_FALLOFF = 24.0  # overbite fades to nothing by the time it reaches the molars


def _integrate(arch, max_s, step=0.05):
    """Sample the half-arch centre line, returning (s, x, z, psi) tuples."""
    p = ARCH_PARAMS[arch]
    s = 0.0
    x = 0.0
    z = 0.0
    out = [(0.0, 0.0, 0.0, 0.0)]
    while s < max_s:
        psi = p["psi_max"] * (1.0 - math.exp(-s / p["ease"]))
        x += math.cos(psi) * step * p["spread"]
        z -= math.sin(psi) * step
        s += step
        out.append((s, x, z, psi))
    return out


def _offset_outward(x, z, psi, sign, amount):
    """Push a point along the arch's buccal normal at that heading.

    The tooth's local +z is buccal, and placing it rotates that by psi, so the
    outward direction in world space is (sin psi, cos psi) on the left side and
    mirrored on the right.
    """
    return x + sign * math.sin(abs(psi)) * amount, z + math.cos(abs(psi)) * amount


class ArchCurve:
    def __init__(self, arch, max_s):
        self.arch = arch
        self.samples = _integrate(arch, max_s)

    def at(self, s):
        """Position and heading at arc length s. Negative s mirrors to the right."""
        side = 1.0 if s >= 0 else -1.0
        s = abs(s)
        idx = min(int(s / 0.05), len(self.samples) - 1)
        _, x, z, psi = self.samples[idx]
        return side * x, z, side * psi


def layout(arch):
    """Return {fdi: dict(pos, psi, spec)} plus the arch curve used."""
    right, left = QUADRANT_ORDER[arch]

    # Total half-arch length drives how far the curve needs to be integrated.
    half_len = sum(spec_for(f)["md"] for f in left)
    curve = ArchCurve(arch, half_len + 6.0)

    placed = {}
    # Both quadrants are seated outwards from the midline, so the right
    # quadrant is walked from the central incisor back to the third molar.
    for teeth, sign in ((left, 1.0), (list(reversed(right)), -1.0)):
        s = 0.0
        for fdi in teeth:
            spec = spec_for(fdi)
            s_centre = s + spec["md"] / 2.0
            x, z, psi = curve.at(sign * s_centre)

            drop = CURVE_OF_SPEE * (s_centre ** 2)
            if arch == "upper":
                # Upper incisors overlap the lower ones and sit slightly in
                # front of them -- without overbite and overjet the arches
                # meet edge to edge, which no real mouth does.
                overbite = OVERBITE * math.exp(-((s_centre / OVERBITE_FALLOFF) ** 2))
                occl_y = OCCLUSAL_GAP + drop - overbite
                x, z = _offset_outward(x, z, psi, sign, OVERJET)
            else:
                # Both arches follow the same curve of Spee, so the posterior
                # clearance stays even instead of wedging open at the back.
                occl_y = drop

            placed[fdi] = dict(spec=spec, x=x, z=z, psi=psi, occl_y=occl_y,
                               s=sign * s_centre)
            s += spec["md"]

    return placed, curve


def transform_tooth(mesh, info, arch):
    """Move a tooth from local space onto the arch. Returns (verts, faces)."""
    psi = info["psi"]
    ca, sa = math.cos(psi), math.sin(psi)
    flip = arch == "upper"
    ch = info["spec"]["ch"]

    verts = []
    for x, y, z in mesh.verts:
        if flip:
            y = -y                      # maxillary crowns hang downwards
        # Rotate about the vertical axis so +x follows the arch and +z is buccal.
        rx = x * ca + z * sa
        rz = -x * sa + z * ca
        verts.append((rx + info["x"], y + info["occl_y"] + (ch if flip else -ch),
                      rz + info["z"]))

    # A negative scale on y reverses triangle winding, so put it back.
    faces = [(a, c, b) for a, b, c in mesh.faces] if flip else list(mesh.faces)
    return verts, faces


def _signed_volume(verts, faces):
    total = 0.0
    for ia, ib, ic in faces:
        ax, ay, az = verts[ia]
        bx, by, bz = verts[ib]
        cx, cy, cz = verts[ic]
        total += (ax * (by * cz - bz * cy)
                  - ay * (bx * cz - bz * cx)
                  + az * (bx * cy - by * cx)) / 6.0
    return total


def cervical_y(info, arch):
    ch = info["spec"]["ch"]
    return info["occl_y"] + (ch if arch == "upper" else -ch)


# --------------------------------------------------------------------------
# Gingiva
# --------------------------------------------------------------------------

# Control points of the ridge cross-section, given as (outward factor,
# millimetres away from the crest). The buccal wall is thinner than the
# lingual one, and the ridge runs deep enough to bury even a canine root --
# with no jawbone in the model, a shallow gum leaves roots dangling in air.
GUM_CONTROL = [
    (0.00, 0.35),
    (0.42, 0.00), (0.66, -2.0), (0.76, -5.5), (0.70, -10.0),
    (0.60, -15.0), (0.44, -20.0),
    (0.00, -23.0),
    (-0.46, -20.0), (-0.64, -15.0), (-0.78, -10.0), (-0.84, -5.5),
    (-0.70, -2.0), (-0.42, 0.00),
]


def _catmull_rom_closed(points, samples):
    """Resample a closed control polygon into a smooth loop."""
    m = len(points)
    out = []
    for i in range(samples):
        u = i * m / samples
        seg = int(u)
        t = u - seg
        p0 = points[(seg - 1) % m]
        p1 = points[seg % m]
        p2 = points[(seg + 1) % m]
        p3 = points[(seg + 2) % m]
        t2, t3 = t * t, t * t * t
        coords = []
        for k in range(2):
            coords.append(0.5 * (
                (2 * p1[k])
                + (-p0[k] + p2[k]) * t
                + (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * t2
                + (-p0[k] + 3 * p1[k] - 3 * p2[k] + p3[k]) * t3
            ))
        out.append(tuple(coords))
    return out


_GUM_DEPTH_REF = 24.0
GUM_SECTION = [(o, v / _GUM_DEPTH_REF) for o, v in _catmull_rom_closed(GUM_CONTROL, 34)]


def build_gingiva(arch, placed, curve, samples_per_mm=1.9):
    """Sweep a scalloped gum ridge along the arch. Returns (verts, faces)."""
    teeth = sorted(placed.values(), key=lambda i: i["s"])
    # Run the ridge a little past the terminal molars so the end caps sit
    # clear of them instead of clipping their distal roots.
    s_min = teeth[0]["s"] - teeth[0]["spec"]["md"] / 2.0 - 4.0
    s_max = teeth[-1]["s"] + teeth[-1]["spec"]["md"] / 2.0 + 4.0

    # Interdental boundaries, where the papillae rise.
    boundaries = []
    for info in teeth:
        boundaries.append(info["s"] - info["spec"]["md"] / 2.0)
    boundaries.append(s_max)

    up = -1.0 if arch == "upper" else 1.0   # which way is "coronal"

    def _interp(s, key):
        """Linear blend of a per-tooth quantity along the arch."""
        if s <= teeth[0]["s"]:
            return key(teeth[0])
        if s >= teeth[-1]["s"]:
            return key(teeth[-1])
        for i in range(len(teeth) - 1):
            a, b = teeth[i], teeth[i + 1]
            if a["s"] <= s <= b["s"]:
                f = (s - a["s"]) / (b["s"] - a["s"])
                return key(a) * (1.0 - f) + key(b) * f
        return key(teeth[-1])

    def ridge_at(s):
        base = _interp(s, lambda i: cervical_y(i, arch))
        bl = _interp(s, lambda i: i["spec"]["bl"])
        root = _interp(s, lambda i: i["spec"]["rl"])

        # Papillae rise towards each interdental contact.
        papilla = 0.0
        for b in boundaries:
            d = abs(s - b)
            if d < 3.2:
                papilla = max(papilla, (1.0 - (d / 3.2) ** 2) ** 1.4)

        crest = base + up * (0.5 + 1.25 * papilla)
        return crest, bl * 0.50, root + 5.0

    n_samples = max(60, int((s_max - s_min) * samples_per_mm))
    rings = []
    for i in range(n_samples + 1):
        s = s_min + (s_max - s_min) * i / n_samples
        x, z, psi = curve.at(s)
        if arch == "upper":
            # The maxillary arch is offset labially for overjet, so its gum
            # has to move with it or the roots break through the surface.
            x, z = _offset_outward(x, z, psi, 1.0 if s >= 0 else -1.0, OVERJET)
        crest, width, depth = ridge_at(s)
        ca, sa = math.cos(psi), math.sin(psi)
        ring = []
        for outward, vertical in GUM_SECTION:
            # local: n along the buccal normal (+z before rotation), y vertical
            ln = outward * width
            rx = ln * sa
            rz = ln * ca
            ring.append((x + rx, crest + up * vertical * depth, z + rz))
        rings.append(ring)

    verts = []
    faces = []
    m = len(GUM_SECTION)
    for ring in rings:
        verts.extend(ring)
    for r in range(len(rings) - 1):
        a = r * m
        b = (r + 1) * m
        for i in range(m):
            j = (i + 1) % m
            if arch == "upper":
                faces.append((a + i, b + j, b + i))
                faces.append((a + i, a + j, b + j))
            else:
                faces.append((a + i, b + i, b + j))
                faces.append((a + i, b + j, a + j))

    # Cap both free ends behind the last molars.
    for ring_index, reverse in ((0, arch == "lower"), (len(rings) - 1, arch == "upper")):
        base = ring_index * m
        cx = sum(verts[base + i][0] for i in range(m)) / m
        cy = sum(verts[base + i][1] for i in range(m)) / m
        cz = sum(verts[base + i][2] for i in range(m)) / m
        apex = len(verts)
        verts.append((cx, cy, cz))
        for i in range(m):
            j = (i + 1) % m
            if reverse:
                faces.append((base + i, base + j, apex))
            else:
                faces.append((base + i, apex, base + j))

    # The sweep direction flips between the two arches, so rather than reason
    # about winding twice, orient the finished shell by its signed volume.
    if _signed_volume(verts, faces) < 0:
        faces = [(a, c, b) for a, b, c in faces]

    return verts, faces
