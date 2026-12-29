# 개발

Node.js 22와 `pnpm` 10을 사용합니다.

```sh
pnpm install --frozen-lockfile
cp .env.example .env.local
pnpm dev
```

실제 카탈로그 행과 관리자 비밀값은 저장소에 없습니다. 지도와 데이터베이스를 확인하려면 자신의 공개
구성값을 `.env.local`에 넣으세요. 데이터베이스를 구성하지 않으면 장소 API는 사용 불가를 알리고,
구성된 빈 데이터베이스는 빈 결과를 반환합니다. 로컬 Supabase는 개발 환경에서만
`HEALTHMAP_ALLOW_LOCAL_DISCOVERY=1`과 루프백 `NEXT_PUBLIC_SUPABASE_URL`을 함께 설정합니다.

## 검사

```sh
pnpm exec biome ci .
pnpm typecheck
pnpm test
pnpm test:integration
pnpm test:deployment
pnpm test:e2e
pnpm build
```

`test:e2e`는 테스트용 응답으로 브라우저 동작을 확인하며 운영 데이터는 검증하지 않습니다. `.local/`은
개발 중 제안 임시 저장소이고 Git과 배포에서 제외됩니다.

`pnpm test:integration:local`은 Docker의 일회용 PostgreSQL에서 마이그레이션과 SQL 계약을 확인합니다.
먼저 `docker pull public.ecr.aws/supabase/postgres:17.6.1.158`으로 이미지를 준비해야 합니다.

배포된 원본의 홈, 숨긴 경로의 404, 장소 API 응답은 다음 명령으로 확인합니다.

```sh
pnpm deploy:smoke --base-url https://your-origin.example
```

## 검색 노출

- 기준 주소는 `https://healthmap-hazel.vercel.app/`이고 `NEXT_PUBLIC_SITE_URL`도 같은 값입니다.
- 프로덕션 홈만 색인을 허용하고 sitemap에도 홈만 넣습니다. 개발, 프리뷰, 테스트 환경은 막습니다.
- `/suggest`는 열려 있지만 `noindex, nofollow`를 유지합니다.
- `/about`, `/privacy`, `/showcase`는 404를 반환합니다. 공개하지 않은 예전 화면은 커밋 `0ed7c48`의
  각 폴더 `hidden-page.tsx`에 있습니다.
- Google과 네이버 소유권 확인 메타태그는 홈의 `metadata.verification`에 있습니다.
