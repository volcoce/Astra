#!/usr/bin/env python3
"""ASTRA screenshot regression: exact width, nonblank rendering, theme color pixels.

This deliberately checks stable *visual invariants*, not pixel-perfect golden
images: font rasterization, Android WebView and OS fonts can vary. Screenshots
are captured by ui-smoke.py with a fixed clock and synthetic profile and uploaded as CI
artifacts for review alongside the machine-readable report.
"""
import json
import os
from pathlib import Path
from PIL import Image

SCREENSHOTS=Path(os.environ.get('ASTRA_SCREENSHOT_DIR','tests/artifacts/screenshots'))
REPORT=Path('tests/artifacts/visual-report.json')
# Anchors come from the shell tokens and element colors in ui/hybrid. Each color
# must occupy a visible region, not just an anti-aliased border pixel.
CASES={
    'today-light-393.png':(393,{'paper':'#FFFAF0','selected_day':'#FF95A9'}),
    'sky-light-393.png':(393,{'paper':'#FFFAF0','fire':'#F5A08E','air':'#F5DA91'}),
    'calendar-light-393.png':(393,{'paper':'#FFFAF0','water_band':'#B9D1EF','fire_band':'#FFC2AE'}),
    'journal-history-light-393.png':(393,{'paper':'#FFFAF0'}),
    'natal-light-393.png':(393,{'paper':'#FFFAF0','fire':'#F5A08E'}),
    'settings-light-393.png':(393,{'panel':'#F7F8F2'}),
    'explore-light-393.png':(393,{'paper':'#FFFAF0','sky_tile':'#ACDEE5'}),
    'today-dark-393.png':(393,{'paper':'#2E233F','selected_day':'#FF95A9'}),
    'calendar-dark-393.png':(393,{'paper':'#2E233F','water_band':'#B0C5EE','fire_band':'#EFA298'}),
    'journal-dark-393.png':(393,{'paper':'#2E233F'}),
    'natal-dark-393.png':(393,{'paper':'#2E233F','fire':'#EE9D93'}),
    'settings-dark-393.png':(393,{'panel':'#36324D'}),
}

def swatch(hexcode):
    return tuple(int(hexcode[index:index+2],16) for index in (1,3,5))

def sample_image(file):
    with Image.open(file) as source:
        image=source.convert('RGB')
        width,height=image.size
        # Downsample using nearest neighbour so tests inspect true CSS pixels,
        # not resampled colours or anti-aliased interpolation.
        small=image.resize((max(1,width//3),max(1,height//3)),
                           Image.Resampling.NEAREST)
        pixels=list(small.getdata())
    return width,height,pixels

def check():
    failures=[]
    report={}
    for filename,(width,anchors) in CASES.items():
        file=SCREENSHOTS/filename
        if not file.is_file():
            failures.append(f'{filename}: screenshot missing')
            continue
        got_width,height,pixels=sample_image(file)
        summary={'width':got_width,'height':height,'sampled_pixels':len(pixels),
                 'distinct_colors':len(set(pixels)),'anchors':{}}
        report[filename]=summary
        if got_width!=width:
            failures.append(f'{filename}: width {got_width} != {width}, possible horizontal overflow')
        if height<380 or len(set(pixels))<20:
            failures.append(f'{filename}: image seems empty or truncated')
        for role,value in anchors.items():
            rgb=swatch(value)
            hits=sum(all(abs(actual-target)<=6 for actual,target in zip(pixel,rgb))
                     for pixel in pixels)
            minimum=max(25,int(len(pixels)*.0008))
            summary['anchors'][role]={'hex':value,'pixels':hits,'minimum':minimum}
            if hits<minimum:
                failures.append(f'{filename}: {role} {value} has {hits} pixels, needs {minimum}')
    REPORT.parent.mkdir(parents=True,exist_ok=True)
    REPORT.write_text(json.dumps({'cases':report,'failures':failures},
                     ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
    print(f'Visual regression: {len(report)}/{len(CASES)} captures validated')
    for filename,entry in report.items():
        print(f"  {filename} ({entry['width']}×{entry['height']}) "
              +', '.join(f"{k}={v['pixels']}" for k,v in entry['anchors'].items()))
    if failures:
        raise AssertionError('\n'.join(failures))

if __name__=='__main__':
    check()
