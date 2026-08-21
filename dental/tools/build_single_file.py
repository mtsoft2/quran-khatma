"""Bundle the viewer into one self-contained HTML file.

    node_modules/.bin/esbuild ... --outfile=bundle.js     (see BUNDLE_CMD below)
    python3 dental/tools/build_single_file.py bundle.js dental-chart.html

The result has no external requests except Google Fonts: three.js, the app, the
model and the metadata are all inlined. Handy for emailing the file, dropping it
on a tablet, or publishing it somewhere that only serves one page.
"""

import base64
import json
import os
import re
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
PUBLIC = os.path.join(HERE, "..", "public")

BUNDLE_CMD = """esbuild dental/public/app.js --bundle --format=esm --minify \\
  --alias:three=dental/public/vendor/three/three.module.js \\
  --alias:three/addons/controls/OrbitControls.js=dental/public/vendor/three/examples/jsm/controls/OrbitControls.js \\
  --alias:three/addons/loaders/GLTFLoader.js=dental/public/vendor/three/examples/jsm/loaders/GLTFLoader.js \\
  --outfile=bundle.js"""


def main():
    if len(sys.argv) < 3:
        print(__doc__)
        print("bundle with:\n" + BUNDLE_CMD)
        return 1

    bundle_path, out_path = sys.argv[1], sys.argv[2]

    html = open(os.path.join(PUBLIC, "index.html")).read()
    bundle = open(bundle_path).read()
    glb = base64.b64encode(open(os.path.join(PUBLIC, "models", "teeth.glb"), "rb").read()).decode()
    meta = json.load(open(os.path.join(PUBLIC, "models", "teeth.json")))

    # Keep only the document body content: the artifact host supplies the
    # doctype, html, head and body wrappers.
    html = re.sub(r"(?is)^.*?<head>", "", html)
    html = html.replace("</head>", "").replace("<body>", "").replace("</body>", "")
    html = re.sub(r"(?is)</html>\s*$", "", html)

    # Swap the import map and module tag for the inlined payload.
    html = re.sub(
        r'(?is)<script type="importmap">.*?</script>\s*'
        r'<script type="module" src="\./app\.js"></script>',
        "__PAYLOAD__",
        html,
    )
    if "__PAYLOAD__" not in html:
        raise SystemExit("could not find the module tags to replace in index.html")

    payload = (
        '<script>\nwindow.__TEETH_GLB = "%s";\nwindow.__TEETH_META = %s;\n</script>\n'
        '<script type="module">\n%s\n</script>'
        % (glb, json.dumps(meta, separators=(",", ":")), bundle)
    )
    html = html.replace("__PAYLOAD__", payload)

    with open(out_path, "w") as fh:
        fh.write(html.strip() + "\n")

    print("wrote %s  (%.1f MB)" % (out_path, os.path.getsize(out_path) / 1e6))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
