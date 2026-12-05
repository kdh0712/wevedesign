# Kakao BizForm+ Integration Setup

The manager can import Kakao Moment BizForm+ responses into `officeConsultation` records. It polls while the manager is open and deduplicates records by Kakao `applyId`.

## Required Kakao Configuration

1. The form must be a Kakao Moment advertising-account `BizForm+` form.
2. The Kakao Developers app and Moment advertising account must use the same business registration number.
3. Request and receive approval for the Kakao Moment additional feature and the `BizForm+ response result lookup` business consent scope.
4. The authorizing Kakao account must have advertising-account access and form-report download permission.
5. Issue a business access token through Kakao Business Authentication.

Official references:

- https://developers.kakao.com/docs/latest/ko/kakaomoment/bizformplus
- https://developers.kakao.com/docs/latest/ko/business-auth/common
- https://developers.kakao.com/docs/latest/ko/business-auth/rest-api
- https://developers.kakao.com/docs/latest/ko/kakaotalk-channel/callback

## Vercel Environment Variables

Configure these only in Vercel. Do not enter tokens in the manager UI or commit them to Git.

```text
KAKAO_BUSINESS_ACCESS_TOKEN=
KAKAO_MOMENT_AD_ACCOUNT_ID=
KAKAO_BIZFORM_PLUS_ID=MA-0000
```

Redeploy after adding or changing environment variables.

## Consultation Kakao Notification

New homepage consultation requests send an internal Aligo Kakao Alimtalk notification to one or more manager phones after the request is saved. The customer template is sent separately when a manager uses the contract-complete action.

```text
ALIGO_API_KEY=
ALIGO_USER_ID=
ALIGO_SENDER_KEY=
ALIGO_SENDER_PHONE=
```

The receiving phones are normally managed in the manager: 외부 채널 tab → 상담 알림 받을 번호 (admin only, up to 5). The list is stored in Firestore (`managerSettings/consultationAlimtalk`) and takes effect immediately without a redeploy. When that list is empty, the environment variable below is used as a fallback.

Configure the manager notification separately. Separate multiple phone numbers with commas:

```text
ALIGO_CONSULTATION_ADMIN_RECEIVER_PHONES=01011112222,01033334444
ALIGO_CONSULTATION_ADMIN_TEMPLATE_CODE=
ALIGO_CONSULTATION_ADMIN_MESSAGE_TEMPLATE=
ALIGO_CONSULTATION_ADMIN_SUBJECT=신규 상담 요청
ALIGO_CONSULTATION_ADMIN_BUTTON_JSON=
```

The manager notification always sends a button. By default it is the approved template's `관리페이지` web link (`https://www.wevedesign.co.kr/manager-weve-7519`). Set `ALIGO_CONSULTATION_ADMIN_BUTTON_JSON` only when the approved template's button changes. Kakao rejects a message whose text or buttons differ from the approved template ("메시지가 템플릿과 일치하지않음"). Typed-out `\n` and Windows line breaks in the message-template variables are converted to real line breaks before sending.

Configure the customer contract-complete template separately. The receiver is taken from the selected customer's phone field when the manager sends the contract-complete notification:

```text
ALIGO_CONSULTATION_CUSTOMER_TEMPLATE_CODE=
ALIGO_CONSULTATION_CUSTOMER_MESSAGE_TEMPLATE=
ALIGO_CONSULTATION_CUSTOMER_SUBJECT=계약 완료 안내
ALIGO_CONSULTATION_CUSTOMER_BUTTON_JSON=
```

Each message-template environment variable must exactly match its approved Alimtalk template text. The manager template supports `#{상담내용}`, `#{고객명}`, `#{연락처}`, `#{주소}`, `#{공간}`, `#{평수}`, `#{예산}`, and `#{희망일}`. The customer contract-complete template supports `#{고객명}` and `#{연락처}`. Set the button JSON only when the approved customer template includes a button.

Set `ALIGO_CONSULTATION_ENABLED=false` to disable the automatic manager notification. The previous single-manager variables remain supported as manager-notification fallbacks, and the previous `ALIGO_CONTRACT_*` variables remain supported as contract-complete fallbacks.

## Customer Progress Kakao Notification

After staff post a daily report to the customer progress page, the manager can send the customer an Aligo Kakao Alimtalk with a button to that site's progress page. Staff choose it per post ("고객에게 알림톡 보내기", off by default) or from the site's record list ("알림톡 보내기" / "다시 보내기"). Nothing is sent automatically, and a record that was already sent needs "다시 보내기" to go out again. The receiver is the site's customer phone, and a mobile number is preferred: the site's mobile, then the linked customer's mobile, then the site's own number, then the customer's own number. The number that is picked must be a mobile number, or the send is refused.

This notification uses the shared `ALIGO_API_KEY`, `ALIGO_USER_ID`, `ALIGO_SENDER_KEY` and `ALIGO_SENDER_PHONE` values above, plus these. Configure them only in Vercel and redeploy after changing them:

```text
ALIGO_PROGRESS_TEMPLATE_CODE=
ALIGO_PROGRESS_MESSAGE_TEMPLATE=
ALIGO_PROGRESS_BUTTON_JSON=
ALIGO_PROGRESS_SUBJECT=공사 진행 안내
ALIGO_PROGRESS_SENDER_KEY=
```

- `ALIGO_PROGRESS_SENDER_KEY` is the sender key (발신프로필 키) of the Kakao channel the progress template is registered on. A Kakao template belongs to exactly one channel: a template on another channel than the consultation templates (for example `@위브현장소식`) fails with "템플릿을 찾을 수 없음" unless this is set. It is optional; without it the shared `ALIGO_SENDER_KEY` is used. Copy it from Aligo → 카카오톡 → 카카오채널(발신프로필) 관리.

- `ALIGO_PROGRESS_TEMPLATE_CODE`, `ALIGO_PROGRESS_MESSAGE_TEMPLATE` and `ALIGO_PROGRESS_BUTTON_JSON` are all required, and none has a default. If any one is missing, the manager shows "알림톡 템플릿 설정이 필요합니다" and records can still be posted without the alimtalk. `ALIGO_PROGRESS_SUBJECT` is optional and defaults to `공사 진행 안내`.
- `ALIGO_PROGRESS_MESSAGE_TEMPLATE` must exactly match the approved template text. Only the message lines go into it; the button lines do not (see the template example below). Kakao rejects any difference ("메시지가 템플릿과 일치하지않음"). Typed-out `\n` and Windows line breaks are converted to real line breaks before sending.
- `ALIGO_PROGRESS_BUTTON_JSON` is the approved button as one line of JSON (see the button value below). Put `#{코드}` in the link; the server replaces it with the site's link code when it sends.
- Variables: `#{고객명}`, `#{현장명}`, `#{날짜}` (the report date written as `YYYY년 M월 D일`, for example `2026년 10월 17일`) and `#{코드}`. Use `#{코드}` in the button link only. The server would also replace it in the message text, but a link code in the visible text is pointless and a needless exposure.
- `ALIGO_TEST_MODE` is optional. With `ALIGO_TEST_MODE=Y` Aligo accepts the request but sends nothing, and the app still logs it as sent. Set it in Vercel's **Preview** environment only, never in Production. On Production it would hide real failures, and the record would then count as already sent, so a plain resend would be blocked until staff choose "다시 보내기". The Preview environment also needs the `ALIGO_PROGRESS_*` values (and the shared Aligo values above), or the preview test cannot send.

Set `ALIGO_PROGRESS_BUTTON_JSON` to this value. It is the same shape as the manager-page button that already sends successfully (`linkType` `WL`, the link in `linkMo`):

```text
{"button":[{"name":"진행 현황 보기","linkType":"WL","linkTypeName":"웹링크","linkMo":"https://www.wevedesign.co.kr/progress/#{코드}"}]}
```

Register the template's button with the mobile link only and leave the PC link empty. That matches the value above. If the PC link was also filled in when the template was registered, add `"linkPc"` with the same address inside the same object:

```text
{"button":[{"name":"진행 현황 보기","linkType":"WL","linkTypeName":"웹링크","linkMo":"https://www.wevedesign.co.kr/progress/#{코드}","linkPc":"https://www.wevedesign.co.kr/progress/#{코드}"}]}
```

The name and the links must match the approved template exactly. Enter the value in Vercel as a single line, with no line breaks. The button always points at the production domain, so a real alimtalk link opens only after this feature is merged and deployed.

Template example (to be registered and approved in Aligo by the owner):

```text
[위브디자인] 공사 진행 안내
#{고객명} 고객님, #{현장명} 현장의 #{날짜} 공사 진행 상황이 등록되었습니다.
아래 버튼을 눌러 사진과 공정 일정을 확인해 주세요.
문의: 031-381-0489

버튼(웹링크) 진행 현황 보기
  모바일웹 링크: https://www.wevedesign.co.kr/progress/#{코드}
  PC 링크: 비워 둠
  채널추가: 체크하지 않음 (정보성 알림톡)
```

Only the four message lines above the blank line go into `ALIGO_PROGRESS_MESSAGE_TEMPLATE`. The lines from `버튼(웹링크)` on describe the button registered in Aligo and do not go into it.

Register the button as a web link named `진행 현황 보기`. The mobile link is `https://www.wevedesign.co.kr/progress/#{코드}` and the PC link is left empty. Leave 채널추가 unchecked, because this is an informational alimtalk.

To check the request format without sending a real message, use `ALIGO_TEST_MODE=Y` on a Preview deployment (see above). The result of every send, and its error if it failed, is stored on the progress record and shown in the site's "알림톡 발송 기록".

## Schedule Text Messages to Vendors (문자)

견적 작업 → 공정 일정 → **일정 문자 보내기** sends each 협력업체 on the 공정표 one text message (SMS, or LMS when it is over 90 bytes) through the Aligo **문자** API (`https://apis.aligo.in/send/`), not KakaoTalk. Nothing is sent automatically; staff pick the vendors and confirm. Rules: `docs/WEVE_WORKING_RULES.md` (Schedule Calendar), spec `docs/superpowers/specs/2026-12-05-schedule-sms-share-design.md`.

It reuses the shared values above, needs no template, and can go out from its own number:

```env
ALIGO_API_KEY=
ALIGO_USER_ID=
ALIGO_SENDER_PHONE=
# Optional: the number the schedule texts come from (e.g. the owner's mobile), so vendors' replies reach a phone.
ALIGO_SCHEDULE_SENDER_PHONE=
```

- Per vendor: the 총괄 관리자 lists our 담당자 (name and number) in 관리자 → 설정 → '공정 일정 문자 보내는 담당자', and each 협력업체 picks one as '문자 보낼 담당자'. That vendor's texts go out from the 담당자's number, so replies reach that person. Each listed number must also be registered as a 발신번호 in Aligo (the 담당자's own phone verification; staff numbers also need 재직증명서 and 발신번호 사용권한 신청서 under the 전송자격인증제, and Aligo limits how many mobile numbers one account may register).
- Vendors without a 담당자 get the texts from `ALIGO_SCHEDULE_SENDER_PHONE` when it is set, else from `ALIGO_SENDER_PHONE`. Either must be a 발신번호 registered in Aligo (문자 → 발신번호 관리; a mobile is registered with the owner's own phone verification and the 발신번호 사용권한 서류 under the 전송자격인증제). Vendors reply to it by text, so a landline sender cannot receive their replies. The popup shows the number, masked. The same API key serves the alimtalk and the 문자 API (one 연동형 API registration).
- `ALIGO_TEST_MODE=Y` (Preview only, as above) adds `testmode_yn=Y`: Aligo checks the request but neither bills nor sends, and the popup shows the record as a test.
- `ALIGO_SMS_API_URL` is optional and only for a fixed-IP relay (below); it defaults to `https://apis.aligo.in/send/`.
- Aligo accepts API calls only from registered server IPs (신청/인증 → 발송서버 IP; a C-class range is allowed, a changing cloud IP is not). Vercel's outbound IPs change. The alimtalk already reaches Aligo from production, so the current registration probably covers the 문자 API too; if a send fails with `-101 인증오류입니다.-IP`, the IP registration is the cause, and the fix is a fixed outbound IP or a relay set in `ALIGO_SMS_API_URL`.
- Price (Aligo FAQ, posted 2023-04): SMS 8.4원, LMS 25.9원 per message, VAT extra, from the same prepaid balance as the alimtalk. With an address, dates and codes almost every message is an LMS.
- Emoji and some symbols are not EUC-KR and would arrive as '?'; the app removes emoji before sending.
- '보냄' in the popup means Aligo accepted the message. Per-number delivery results are in Aligo → 전송결과조회 (final after 24 hours).
- Firestore is required (the vendor phones, the site address and the send log `scheduleSmsLogs` are read and written by the server service account).

## Import Behavior

- Endpoint: `POST /api/integrations/kakao-bizform/sync`
- Authentication: existing manager request header
- Poll interval: 30 seconds while the manager is unlocked
- Deduplication key: form ID plus Kakao `applyId`
- Source label: `카카오 비즈니스폼+ · {inflowSource}`
- Name, phone, address, submitted time, and all question answers are preserved.
- Common question titles are mapped to site type, area, status, reason, budget, and timeline when recognizable.

## Channel Chat Limitation

The standard KakaoTalk Channel webhook only reports channel add/block relationship changes. It does not expose incoming 1:1 chat messages or unread counts. Chat notifications require a Kakao i Connect/BizMessage `상담톡` integration through an approved dealer and that provider's webhook credentials.
