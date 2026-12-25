BLUUEFFECT starter files

1) ZIP 압축을 풀고 모든 파일과 assets 폴더를 새 GitHub 저장소의 최상위(root)에 업로드하세요.
2) 배경 이미지가 준비되면 assets 폴더에 background.jpg 이름으로 넣으세요. 이미지가 없으면 그라데이션 배경으로 표시됩니다.
3) config.js에서 Supabase Project URL과 Publishable Key를 입력하세요.
   - sb_publishable_... 키 또는 대시보드에서 제공되는 publishable key만 사용
   - secret / service_role 키는 절대 브라우저 파일에 넣지 마세요.
4) GitHub Settings > Pages에서 Deploy from a branch / main / root 설정.
5) 공개 사이트: GitHub Pages 주소 / 관리자: 주소 뒤에 admin.html

Supabase에는 이미 만든 posts 테이블, images 버킷, RLS 정책이 필요합니다.
관리자 이메일은 현재 SQL 정책에 지정한 ae.just.k@gmail.com 계정이어야 합니다.
SNS/영상 링크는 현재 외부 링크 버튼으로 표시합니다. SNS 임베드는 플랫폼별 지원 여부가 달라 추후 추가할 수 있습니다.
