#!/bin/zsh
# Выкладка сайта Jobovići на GitHub Pages. Запуск: zsh ~/jobovici-site/deploy.sh
# Первый запуск создаёт публичный репозиторий и включает Pages, повторные — пушат index.html.
# Токен: ~/gh_token.txt (classic PAT с правом repo).
set -e
SITE=~/jobovici-site
TOK=$(cat ~/gh_token.txt | tr -d '[:space:]')
OWNER=pavelstupko-netizen; REPO=jobovici-tim-7k2p9x
api(){ curl -s -o /tmp/gh.out -w "%{http_code}" -H "Authorization: token $TOK" -H "Accept: application/vnd.github+json" "$@"; }
code=$(api https://api.github.com/repos/$OWNER/$REPO)
if [ "$code" = "404" ]; then
  echo "создаю репозиторий $REPO…"
  api -X POST https://api.github.com/user/repos -d "{\"name\":\"$REPO\",\"description\":\"Jobovići — страница команды\",\"private\":false,\"has_issues\":false,\"has_wiki\":false}" >/dev/null
fi
cd "$SITE"
[ -d .git ] || { git init -q -b main; git config user.name "$OWNER"; git config user.email "$OWNER@users.noreply.github.com"; }
git add -A
git commit -q -m "Jobovići: $(date +%Y-%m-%d\ %H:%M)" || true
ASK=$(mktemp); echo '#!/bin/sh' > "$ASK"; echo "cat ~/gh_token.txt" >> "$ASK"; chmod +x "$ASK"
GIT_ASKPASS="$ASK" git push -q https://x-access-token@github.com/$OWNER/$REPO.git main 2>&1 | grep -v "No such file" || true
rm -f "$ASK"
code=$(api https://api.github.com/repos/$OWNER/$REPO/pages)
if [ "$code" = "404" ]; then
  echo "включаю Pages…"
  api -X POST https://api.github.com/repos/$OWNER/$REPO/pages -d '{"source":{"branch":"main","path":"/"}}' >/dev/null
fi
for i in 1 2 3 4 5 6 7 8 9 10 11 12; do
  sleep 6; api https://api.github.com/repos/$OWNER/$REPO/pages >/dev/null
  st=$(python3 -c "import json;print(json.load(open('/tmp/gh.out')).get('status'))")
  echo "Pages: $st"; [ "$st" = "built" ] && break
done
echo "Адрес: https://$OWNER.github.io/$REPO/"
