#!/usr/bin/env python3
"""Lay the Cycles renders from build_characters.py out as presentation sheets.

    python make_sheets.py RENDER_DIR OUT_DIR --font BlackHanSans-Regular.ttf
"""
import os, sys, argparse
from PIL import Image, ImageDraw, ImageFont

ap = argparse.ArgumentParser()
ap.add_argument('renders'); ap.add_argument('out'); ap.add_argument('--font', default='')
A = ap.parse_args()
os.makedirs(A.out, exist_ok=True)
BG, INK, DIM, RED, CREAM = (14, 11, 13), (236, 230, 222), (150, 140, 136), (227, 38, 47), (241, 231, 214)

def font(sz):
    try: return ImageFont.truetype(A.font, sz)
    except Exception: return ImageFont.load_default(size=sz)

def img(name): return Image.open(os.path.join(A.renders, name + '.png')).convert('RGB')

def header(g, w, title, sub):
    g.text((48, 34), title, font=font(46), fill=INK)
    g.text((48, 92), sub, font=font(22), fill=DIM)
    g.line([(48, 132), (w - 48, 132)], fill=(60, 40, 44), width=2)

# 1. turnaround: dealer and player, front / three-quarter / side / back
views = [('front', '정면'), ('three_quarter', '3/4'), ('side', '측면'), ('back', '후면')]
cw, ch = 480, 720
W, H = 48 * 2 + 160 + 4 * cw + 3 * 16, 150 + 50 + 2 * ch + 24 + 40
sheet = Image.new('RGB', (W, H), BG); g = ImageDraw.Draw(sheet)
header(g, W, '붉은 방 구라 주사위 - 캐릭터 시트', 'Blender 5.3 / Cycles   서브디비전 모델링, 50본 리그, 피부 SSS, LED 바이저 발광')
for j, (v, label) in enumerate(views):
    g.text((48 + 160 + j * (cw + 16) + cw // 2, 172), label, font=font(26), fill=DIM, anchor='mm')
for i, (who, name, col) in enumerate((('dealer', '딜러', RED), ('player', '플레이어', CREAM))):
    y = 200 + i * (ch + 24)
    g.text((48, y + 20), name, font=font(40), fill=col)
    g.text((48, y + 72), '등번호 %d' % i, font=font(22), fill=DIM)
    g.text((48, y + 102), '표정: ' + ('점 눈 + 비웃음' if i == 0 else '바 눈 + 그릴'), font=font(22), fill=DIM)
    for j, (v, _) in enumerate(views):
        sheet.paste(img('%s_%s' % (who, v)).resize((cw, ch), Image.LANCZOS), (48 + 160 + j * (cw + 16), y))
sheet.save(os.path.join(A.out, 'turnaround_sheet.png'))

# 2. details: hood + LED visor, and the hand on its rib-knit cuff from both sides
d = [('head', '후드와 LED 바이저'), ('hand_front', '손 - 엄지 쪽'), ('hand_back', '손 - 손등')]
cs = 620
W2, H2 = 48 * 2 + 3 * cs + 2 * 16, 150 + 30 + cs + 70
sh2 = Image.new('RGB', (W2, H2), BG); g = ImageDraw.Draw(sh2)
header(g, W2, '디테일', '서브디비전 손: 3마디 손가락, 마주 보는 엄지, 손톱, 손등 힘줄, 손끝 혈색   니트 소매끝, 퀼팅 소매')
for j, (n, label) in enumerate(d):
    x = 48 + j * (cs + 16)
    sh2.paste(img(n).resize((cs, cs), Image.LANCZOS), (x, 170))
    g.text((x, 170 + cs + 18), label, font=font(26), fill=INK)
sh2.save(os.path.join(A.out, 'detail_sheet.png'))

img('duo').save(os.path.join(A.out, 'key_art.png'))
print('sheets ok')
