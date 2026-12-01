"""Original Realmfall armoured ice crawler. Build with Blender 4.3.2."""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from lib.arachnid import arachnid

arachnid('src/assets/ice-crawler.glb', crawler=True)
