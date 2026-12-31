# Blender 캐릭터 (딜러 · 플레이어)

게임 속 두 캐릭터를 Blender로 다시 만든 파일입니다. 모델, 리그, 머티리얼, 렌더를 `build_characters.py` 한 파일이 전부 만듭니다.

| 파일 | 내용 |
| --- | --- |
| `characters.blend` | 두 캐릭터, 리그, 스튜디오 조명, 카메라. 텍스처가 파일 안에 들어 있습니다 |
| `dealer.glb`, `player.glb` | 스킨 웨이트가 들어간 리그 모델(glTF). 게임 엔진이나 three.js에서 바로 불러올 수 있습니다 |
| `sheets/turnaround_sheet.png` | 정면, 3/4, 측면, 후면 턴어라운드 |
| `sheets/detail_sheet.png` | 후드와 LED 바이저, 손 클로즈업 |
| `sheets/key_art.png` | 두 캐릭터 키 아트 |

## 모델링 방식
- **손**: 로우폴리 케이지를 박스 모델링한 뒤 Subdivision Surface로 매끈하게 만들었습니다.
  - 손바닥에서 손가락과 엄지까지 한 덩어리 메시입니다.
  - 손가락마다 3마디가 있고, 마디에 너클이 솟아 있습니다.
  - 엄지는 손바닥 아래쪽에서 브리지로 뽑아냈습니다.
  - 손톱은 손끝 표면에 레이캐스트로 얹었습니다.
  - 버텍스 컬러로 손끝과 너클에 혈색을 넣었습니다.
- **옷**
  - 퀼팅 패딩 몸판과 소매: 배플 단면을 파라메트릭으로 만들었습니다.
  - 니트 소매끝과 발목 시보리: 실제 골 지오메트리에 Solidify를 썼습니다.
  - 후드: Solidify를 썼습니다.
  - 운동화: 커브를 돌출한 뒤 테이퍼를 줬습니다.
- **리그**: 50본 아마추어입니다(척추, 목, 머리, 팔, 손가락 3마디 × 5, 다리).
  - 웨이트는 관절마다 부드럽게 블렌딩했습니다.
  - 손가락 롤은 손등 방향으로 맞춰서 X축으로 회전하면 손가락이 굽습니다.
- **머티리얼**
  - 피부: Principled BSDF, Subsurface Scattering
  - 나일론: 코트와 립스탑 범프
  - 바이저: LED 도트를 발광 텍스처로 넣었습니다

## 다시 만들기
```
pip install bpy pillow numpy
python build_characters.py --out out --font BlackHanSans-Regular.ttf --samples 64
python make_sheets.py out/renders out/sheets --font BlackHanSans-Regular.ttf
```
`--only dealer_front,hand_back`처럼 렌더를 골라서 만들 수 있습니다.
`--scale .5 --samples 16`을 주면 빠른 미리보기로 렌더합니다.
