"""
Procedural dental anatomy generator.

Every vertex here is computed from published average tooth dimensions
(Wheeler's Dental Anatomy, Physiology and Occlusion -- mesiodistal width,
buccolingual width, crown height, root length). Nothing is imported from a
3D model library, so the resulting geometry carries no upstream licence:
it is an original work owned by whoever runs this script.

Units are millimetres. Local axes for a single tooth:
    +x  mesiodistal
    +y  occlusal / incisal (crown grows up, root grows down)
    +z  buccal
Angle theta is measured so that theta = 90 deg points buccally.

Pure standard library -- no numpy, no bpy. The same functions are reused by
blender_build.py to create real Blender objects.
"""

import math

TAU = math.pi * 2

# --------------------------------------------------------------------------
# Average dimensions, in mm.
#   md       mesiodistal crown width
#   bl       buccolingual crown width
#   ch       crown height
#   rl       root length
#   kind     drives the occlusal / incisal shaping
#   roots    root layout key
# --------------------------------------------------------------------------
TOOTH_SPECS = {
    # ---- maxillary (quadrants 1 and 2) ----
    1: dict(md=8.5, bl=7.0, ch=10.5, rl=13.0, kind="incisor",  roots="single"),
    2: dict(md=6.5, bl=6.0, ch=9.0,  rl=13.0, kind="incisor",  roots="single"),
    3: dict(md=7.5, bl=8.0, ch=10.0, rl=17.0, kind="canine",   roots="single"),
    4: dict(md=7.0, bl=9.0, ch=8.5,  rl=14.0, kind="premolar", roots="two_bl"),
    5: dict(md=6.7, bl=9.0, ch=8.5,  rl=14.0, kind="premolar", roots="single"),
    6: dict(md=10.0, bl=11.0, ch=7.5, rl=13.0, kind="molar",   roots="three"),
    7: dict(md=9.5, bl=11.0, ch=7.0, rl=12.5, kind="molar",    roots="three"),
    8: dict(md=8.5, bl=10.0, ch=6.5, rl=11.0, kind="molar",    roots="three"),
}

MANDIBULAR_SPECS = {
    1: dict(md=5.0, bl=6.0, ch=9.0,  rl=12.5, kind="incisor",  roots="single"),
    2: dict(md=5.5, bl=6.5, ch=9.5,  rl=14.0, kind="incisor",  roots="single"),
    3: dict(md=7.0, bl=7.5, ch=11.0, rl=16.0, kind="canine",   roots="single"),
    4: dict(md=7.0, bl=7.5, ch=8.5,  rl=14.0, kind="premolar", roots="single"),
    5: dict(md=7.5, bl=8.5, ch=8.0,  rl=14.5, kind="premolar", roots="single"),
    6: dict(md=11.0, bl=10.5, ch=7.5, rl=14.0, kind="molar",   roots="two_md"),
    7: dict(md=10.5, bl=10.0, ch=7.0, rl=13.0, kind="molar",   roots="two_md"),
    8: dict(md=10.0, bl=9.5, ch=6.5, rl=11.0, kind="molar",    roots="two_md"),
}

# Occlusal shaping per tooth kind.
#   kx, kz        how far the crown tip converges in x / z (1.0 = no taper)
#   rim_depth     how far the rim dips between the cusp ridges
#   centre_off    height of the cap centre relative to the cusp tips
#   cusps         angles (deg) of the cusp ridges
#   cusp_sharp    concentration of each cusp ridge
KIND_SHAPE = {
    "incisor":  dict(kx=0.90, kz=0.06, rim_depth=0.55, centre_off=-0.10,
                     cusps=(90.0, 270.0), cusp_sharp=1.1),
    "canine":   dict(kx=0.34, kz=0.10, rim_depth=1.90, centre_off=1.35,
                     cusps=(90.0, 270.0), cusp_sharp=1.4),
    # Posterior shaping is driven by cusp_h / fossa_d instead.
    "premolar": dict(cusp_h=1.75, fossa_d=1.25, cusp_r=0.70, cusp_spread=0.32,
                     cusps=(90.0, 270.0), cusp_sharp=1.7),
    "molar":    dict(cusp_h=1.95, fossa_d=1.55, cusp_r=0.72, cusp_spread=0.30,
                     cusps=(52.0, 128.0, 232.0, 308.0), cusp_sharp=1.9),
}

POSTERIOR = ("premolar", "molar")

# Superellipse exponent controls how square the cross-section reads.
KIND_EXPONENT = {"incisor": 2.35, "canine": 2.05, "premolar": 2.15, "molar": 2.75}

# The buccal cusp of a lower molar / premolar sits higher than the lingual one.
CUSP_BIAS = {90.0: 1.0, 270.0: 0.80, 52.0: 1.0, 128.0: 1.0, 232.0: 0.88, 308.0: 0.88}


def spec_for(fdi):
    """Return the anatomical spec for an FDI tooth number such as 16 or 41."""
    quadrant, index = divmod(fdi, 10)
    if quadrant in (1, 2):
        return dict(TOOTH_SPECS[index])
    if quadrant in (3, 4):
        return dict(MANDIBULAR_SPECS[index])
    raise ValueError("unsupported FDI number: %r" % fdi)


# --------------------------------------------------------------------------
# Small vector helpers
# --------------------------------------------------------------------------

def _superellipse(theta, rx, rz, n):
    c, s = math.cos(theta), math.sin(theta)
    # Signed power keeps the shape symmetric across all four quadrants.
    x = rx * math.copysign(abs(c) ** (2.0 / n), c)
    z = rz * math.copysign(abs(s) ** (2.0 / n), s)
    return x, z


def _crown_contour(t):
    """Width multiplier from the cervical line (t=0) to the occlusal table (t=1).

    Real crowns bulge at the height of contour a third of the way up, then
    converge again towards the occlusal surface. Flat cylinders look fake.
    """
    if t < 0.34:
        u = t / 0.34
        return 0.79 + 0.21 * math.sin(u * math.pi / 2)
    u = (t - 0.34) / 0.66
    return 1.0 - 0.17 * (u ** 1.55)


def _cusp_profile(theta_deg, shape):
    """0..1 ridge height around the rim: 1 at a cusp tip, 0 in the groove."""
    best = 0.0
    for centre in shape["cusps"]:
        d = abs((theta_deg - centre + 180.0) % 360.0 - 180.0)
        span = 180.0 / len(shape["cusps"])
        v = max(0.0, 1.0 - (d / span) ** shape["cusp_sharp"])
        best = max(best, v * CUSP_BIAS.get(centre, 1.0))
    return best


# --------------------------------------------------------------------------
# Mesh assembly primitives
# --------------------------------------------------------------------------

class Mesh:
    """Vertex / triangle soup with shared vertices so normals average smoothly."""

    def __init__(self):
        self.verts = []
        self.faces = []

    def add_ring(self, points):
        base = len(self.verts)
        self.verts.extend(points)
        return base

    def bridge(self, a, b, count):
        """Stitch two equally sized rings starting at indices a and b."""
        for i in range(count):
            j = (i + 1) % count
            self.faces.append((a + i, b + i, b + j))
            self.faces.append((a + i, b + j, a + j))

    def fan(self, ring, count, apex):
        api = len(self.verts)
        self.verts.append(apex)
        for i in range(count):
            j = (i + 1) % count
            self.faces.append((ring + i, api, ring + j))
        return api

    def fan_reverse(self, ring, count, apex):
        api = len(self.verts)
        self.verts.append(apex)
        for i in range(count):
            j = (i + 1) % count
            self.faces.append((ring + i, ring + j, api))
        return api

    def merge(self, other):
        offset = len(self.verts)
        self.verts.extend(other.verts)
        self.faces.extend((a + offset, b + offset, c + offset) for a, b, c in other.faces)


def compute_normals(mesh):
    """Area-weighted smooth normals."""
    normals = [[0.0, 0.0, 0.0] for _ in mesh.verts]
    for ia, ib, ic in mesh.faces:
        ax, ay, az = mesh.verts[ia]
        bx, by, bz = mesh.verts[ib]
        cx, cy, cz = mesh.verts[ic]
        ux, uy, uz = bx - ax, by - ay, bz - az
        vx, vy, vz = cx - ax, cy - ay, cz - az
        nx = uy * vz - uz * vy
        ny = uz * vx - ux * vz
        nz = ux * vy - uy * vx
        for idx in (ia, ib, ic):
            normals[idx][0] += nx
            normals[idx][1] += ny
            normals[idx][2] += nz
    out = []
    for nx, ny, nz in normals:
        length = math.sqrt(nx * nx + ny * ny + nz * nz)
        if length < 1e-9:
            out.append((0.0, 1.0, 0.0))
        else:
            out.append((nx / length, ny / length, nz / length))
    return out


# --------------------------------------------------------------------------
# Crown and root construction
# --------------------------------------------------------------------------

def _occlusal_height(r, theta_deg, shape):
    """Height of the occlusal surface above the reference plane.

    r is 1 at the crown's widest occlusal contour and 0 at the centre. Cusp
    tips sit inboard of the rim, which is what makes marginal ridges and
    developmental grooves appear instead of a flat table.
    """
    bump = math.exp(-(((r - shape["cusp_r"]) / shape["cusp_spread"]) ** 2))
    cusp = shape["cusp_h"] * _cusp_profile(theta_deg, shape) * bump
    fossa = shape["fossa_d"] * ((1.0 - r) ** 1.35)
    return cusp - fossa


def _build_crown(spec, segments, rings):
    shape = KIND_SHAPE[spec["kind"]]
    n = KIND_EXPONENT[spec["kind"]]
    rx, rz = spec["md"] / 2.0, spec["bl"] / 2.0
    ch = spec["ch"]
    posterior = spec["kind"] in POSTERIOR

    mesh = Mesh()
    thetas = [i * TAU / segments for i in range(segments)]
    deg = [math.degrees(a) for a in thetas]

    # Reference plane so that the highest point of the crown lands on ch.
    plane = ch - shape["cusp_h"] if posterior else ch

    ring_indices = []
    for r in range(rings + 1):
        t = r / rings
        scale = _crown_contour(t)
        y = plane * t if posterior else ch * t
        pts = []
        for a in thetas:
            x, z = _superellipse(a, rx * scale, rz * scale, n)
            pts.append((x, y, z))
        ring_indices.append(mesh.add_ring(pts))

    for r in range(rings):
        mesh.bridge(ring_indices[r], ring_indices[r + 1], segments)

    rim = ring_indices[-1]
    rim_xz = [(mesh.verts[rim + i][0], mesh.verts[rim + i][2]) for i in range(segments)]

    if posterior:
        # Lift the rim onto the occlusal surface, then walk inwards.
        for i in range(segments):
            x, _, z = mesh.verts[rim + i]
            mesh.verts[rim + i] = (x, plane + _occlusal_height(1.0, deg[i], shape), z)

        prev = rim
        for r in (0.86, 0.72, 0.58, 0.42, 0.24, 0.10):
            pts = []
            for i in range(segments):
                bx, bz = rim_xz[i]
                pts.append((bx * r, plane + _occlusal_height(r, deg[i], shape), bz * r))
            cur = mesh.add_ring(pts)
            mesh.bridge(prev, cur, segments)
            prev = cur
        mesh.fan(prev, segments, (0.0, plane + _occlusal_height(0.0, 0.0, shape), 0.0))
        return mesh, ring_indices[0]

    # Anterior teeth: the crown converges to an incisal edge or a single cusp.
    rim_y = []
    for i in range(segments):
        drop = (1.0 - _cusp_profile(deg[i], shape)) * shape["rim_depth"]
        x, y, z = mesh.verts[rim + i]
        mesh.verts[rim + i] = (x, y - drop, z)
        rim_y.append(y - drop)

    centre_y = ch + shape["centre_off"]
    cap_rings = 3
    prev = rim
    for c in range(1, cap_rings + 1):
        f = c / (cap_rings + 1.0)
        sx = 1.0 - (1.0 - shape["kx"]) * f
        sz = 1.0 - (1.0 - shape["kz"]) * f
        ease = f ** 0.85
        pts = []
        for i in range(segments):
            bx, bz = rim_xz[i]
            y = rim_y[i] * (1.0 - ease) + centre_y * ease
            pts.append((bx * sx, y, bz * sz))
        cur = mesh.add_ring(pts)
        mesh.bridge(prev, cur, segments)
        prev = cur

    mesh.fan(prev, segments, (0.0, centre_y, 0.0))
    return mesh, ring_indices[0]


ROOT_LAYOUTS = {
    # (x factor, z factor, radius factor) per root
    "single": [(0.0, 0.0, 1.0)],
    "two_bl": [(0.0, 0.34, 0.62), (0.0, -0.34, 0.62)],
    "two_md": [(-0.36, 0.0, 0.64), (0.36, 0.0, 0.64)],
    "three":  [(-0.40, 0.34, 0.52), (0.40, 0.34, 0.52), (0.0, -0.36, 0.60)],
}


def _build_root(spec, segments, rings, offset_x, offset_z, radius_factor):
    rx = spec["md"] / 2.0 * 0.74 * radius_factor
    rz = spec["bl"] / 2.0 * 0.74 * radius_factor
    length = spec["rl"]
    mesh = Mesh()
    thetas = [i * TAU / segments for i in range(segments)]

    ring_indices = []
    for r in range(rings + 1):
        t = r / rings
        # Roots taper fast at first, then run almost straight to the apex.
        scale = (1.0 - t) ** 0.62
        y = 0.6 - length * t
        # Gentle distal curvature, which is what real roots do.
        bend = 0.9 * (t ** 2.2) * (1.0 if offset_x >= 0 else -1.0)
        pts = []
        for a in thetas:
            x, z = _superellipse(a, max(rx * scale, 0.04), max(rz * scale, 0.04), 2.0)
            pts.append((x + offset_x * spec["md"] / 2.0 + bend,
                        y,
                        z + offset_z * spec["bl"] / 2.0))
        ring_indices.append(mesh.add_ring(pts))

    for r in range(rings):
        mesh.bridge(ring_indices[r], ring_indices[r + 1], segments)

    apex_bend = 0.9 * (1.0 if offset_x >= 0 else -1.0)
    mesh.fan_reverse(ring_indices[-1], segments,
                     (offset_x * spec["md"] / 2.0 + apex_bend, 0.6 - length,
                      offset_z * spec["bl"] / 2.0))
    return mesh


def build_tooth(fdi, segments=40, crown_rings=10, root_rings=6):
    """Build one tooth in local coordinates: crown up from y=0, root down."""
    spec = spec_for(fdi)
    mesh, cervical_ring = _build_crown(spec, segments, crown_rings)

    # Seal the cervical line so the crown is closed even with the gingiva hidden.
    mesh.fan_reverse(cervical_ring, segments, (0.0, -0.35, 0.0))

    for ox, oz, rf in ROOT_LAYOUTS[spec["roots"]]:
        mesh.merge(_build_root(spec, segments, root_rings, ox, oz, rf))

    return mesh, spec
