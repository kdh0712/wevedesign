# 아파트 이름으로 주소·평수 넣기

Asked for by the 대표 on 2026-12-31: staff type a site's address by hand; they want to find it by the apartment's or building's name, and have the 평수 filled in. The example screens were approved the same day ("이대로 만들기").

## What staff see

In 고객·현장 (new site and edit) and in 견적 작업's 현장 정보 수정, the 현장 part starts with 주소 and a [주소 찾기] button.

1. [주소 찾기] opens Kakao's address search inside the form. Text just typed into 주소 is searched at once.
2. Picking a result fills 주소 (`경기 예시시 행복로 36 (행복동, 행복마을3단지)`) and 현장명 (`행복마을3단지`), and shows 동 and 호.
3. 동·호 are added to 주소 and 현장명. [평수 찾기] asks the 건축물대장 for that unit and fills 평수, showing 전용 and 공급 so staff can check it.

Rules:

- A field the form filled in is green while it still holds that value. Only an empty field or one still holding what the form put there is filled; what staff typed stays. Picking an address is the one exception: it replaces 주소, because that is what the button is for.
- Picking another building or changing 동·호 clears a 평수 the form had filled in for the previous unit. When 현장명 or 평수 was written already, the form says it left them.
- Words added after the filled 주소 ('(후문)') stay when 동·호 change. An address rewritten by hand is no longer the picked building: 동·호 go away, a 평수 that was filled in is cleared, and staff are asked to check 현장명 and 평수.
- Nothing here blocks saving: the search not opening, a unit not found and a missing key each say so and leave the fields to type in.
- 동·호 go into 주소 too, which the example picture did not show: 공정 문자 to the trades and the printed 공정표 name the site by its address only, so without them nobody would know which home it is. They go after the parentheses, where `publicPlace` (홈페이지 실시간 시공 현장) never reads them.

## 평수

- 건축HUB 건축물대장 전유공용면적 (`getBrExposPubuseAreaInfo`), by 법정동코드, 번지, 동, 호. Free; needs a key from 공공데이터포털 in `BUILDING_REGISTER_API_KEY` (either the Encoding or the Decoding form). Without the key [평수 찾기] is not shown and the rest works.
- 공급 = 전용 + 주거공용. By 주택공급에 관한 규칙, 주거공용 is the shared area above ground (계단, 복도, 현관); 지하층, 관리사무소, 노인정 and the like are 그 밖의 공용. So shared rows of 부속건축물, below ground, or named as such facilities are left out, and a 대피소 or 창고 kept with the home is not counted as 전용. 평수 = 공급 ÷ 3.305785, rounded.
- 동 and 호 are written in several ways in the register (`219`, `112동`; `1502호`, `1003`), so the usual ways are asked at once and every answer is compared without 제, 동, 호 and leading zeros. When 동 finds nothing, 호 alone is asked and the 동 is looked for in the building's name.
- No 평수 is filled in when the answer could be another home (several units fit, or the list is too long to read whole). When 전용 ÷ 공급 is outside 55–92%, or one shared row mixes stairs with machine rooms, only 전용 is shown.
- Not known from the documents and still to be checked with a real key: the exact error answers and which rows older buildings have. The parser therefore accepts the known shapes and says "못 찾았어요" or "잠시 뒤" rather than guess.

## Approaches

- **Kakao's search inside the form (chosen).** No key, no limit, already on the homepage, searches by building name and returns the 법정동코드 and 번지 the register needs.
- Kakao Local or 도로명주소 API with our own list: our own look, but another key and our own handling of 단지 with several entrances.
- 공동주택 기본정보 (K-apt) for a list of unit types: only larger complexes, no 동·호, and the sizes are 전용 only.

## Parts

- `app/lib/site-address.ts`: pure rules (address, lot, unit words, what may be filled).
- `app/api/manager/_building-register.ts`: request variants, answer parsing, area rules, the lookup with an injected `fetch`. `app/api/manager/building-area/route.ts`: `GET` says whether the key is there, `POST` looks a unit up; for accounts that may save a site. The key never leaves the server and is never logged; no customer name or number is sent out.
- `app/manager-weve-7519/kakao-postcode.ts` (loads Kakao's script on first use) and `site-address-fields.tsx` (the hook and the fields both screens use).
