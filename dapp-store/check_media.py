"""Check dapp-store/media against the dApp Store listing rules. Run: python dapp-store/check_media.py"""
import glob, os, sys
from PIL import Image

here = os.path.join(os.path.dirname(os.path.abspath(__file__)), "media")
errors = []

def check(name, size, opaque=False):
    path = os.path.join(here, name)
    im = Image.open(path)
    if im.size != size:
        errors.append(f"{name}: {im.size}, need {size}")
    if opaque and im.mode not in ("RGB", "L"):
        errors.append(f"{name}: mode {im.mode}, icon must have no transparency")

check("icon-512.png", (512, 512), opaque=True)
check("banner-1200x600.png", (1200, 600))
check("feature-graphic-1200x1200.png", (1200, 1200))

shots = sorted(glob.glob(os.path.join(here, "screenshot-*")))
if not 4 <= len(shots) <= 8:
    errors.append(f"{len(shots)} screenshots, need 4 to 8")
sizes = {Image.open(s).size for s in shots}
if len(sizes) != 1:
    errors.append(f"screenshots differ in size: {sizes}")
for s in shots:
    w, h = Image.open(s).size
    if w * 16 != h * 9:
        errors.append(f"{os.path.basename(s)}: {w}x{h} is not 9:16")
    if min(w, h) < 1080:
        errors.append(f"{os.path.basename(s)}: under 1080 px")
    if os.path.getsize(s) > 3 * 1024 * 1024:
        errors.append(f"{os.path.basename(s)}: over 3 MB")

print("\n".join(errors) or f"OK: icon, banner, feature graphic, {len(shots)} screenshots")
sys.exit(1 if errors else 0)
