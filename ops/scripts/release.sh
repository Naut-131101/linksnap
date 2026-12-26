#!/usr/bin/env bash
# Kích hoạt hoặc quay lui một bản phát hành. Chạy bằng user "deploy" trên VPS.
#   release.sh deploy <mã-commit>   giải nén + chuyển sang bản mới
#   release.sh rollback             quay về bản liền trước
#
# Mỗi bản nằm riêng trong releases/<commit>; "current" là symlink trỏ tới bản
# đang chạy. Đổi bản = đổi symlink, nên quay lui chỉ mất vài giây.
set -euo pipefail

BASE=${LINKSNAP_BASE:-/opt/linksnap}
PORTS=(4001 4002)
KEEP=5

point_to() { # đổi symlink kiểu atomic: không có khoảnh khắc nào "current" bị thiếu
  ln -sfn "$2" "$BASE/$1.tmp"
  mv -T "$BASE/$1.tmp" "$BASE/$1"
}

wait_healthy() { # đợi instance khỏe VÀ đúng phiên bản mong muốn, tối đa 20 giây
  local port=$1 version=$2
  for _ in $(seq 20); do
    if curl -fs -m 3 "http://127.0.0.1:$port/api/health" | grep -q "\"version\":\"$version\""; then
      return 0
    fi
    sleep 1
  done
  return 1
}

restart_all() { # lần lượt từng instance: luôn còn một bên phục vụ người dùng
  local version=$1 port
  for port in "${PORTS[@]}"; do
    sudo /usr/bin/systemctl restart "linksnap@$port" < /dev/null || return 1
    wait_healthy "$port" "$version" || { echo "✗ Cổng $port không khỏe"; return 1; }
    echo "✓ Cổng $port đang chạy bản $version"
  done
}

activate() {
  local version=$1 old=""
  [ -L "$BASE/current" ] && old=$(basename "$(readlink "$BASE/current")")

  point_to current "$BASE/releases/$version"
  if restart_all "$version"; then
    if [ -n "$old" ] && [ "$old" != "$version" ]; then point_to previous "$BASE/releases/$old"; fi
    return 0
  fi

  if [ -n "$old" ] && [ "$old" != "$version" ]; then
    echo "→ Tự quay về bản $old"
    point_to current "$BASE/releases/$old"
    restart_all "$old" || echo "✗ Bản cũ cũng không khỏe, cần vào kiểm tra tay"
  fi
  return 1
}

prune() { # giữ KEEP bản mới nhất, không bao giờ xóa bản current/previous
  local dir
  find "$BASE/releases" -mindepth 1 -maxdepth 1 -type d -printf '%T@ %p\n' | sort -rn |
    tail -n +$((KEEP + 1)) | cut -d' ' -f2- | while read -r dir; do
    [ "$dir" = "$(readlink "$BASE/current")" ] && continue
    [ "$dir" = "$(readlink "$BASE/previous" || true)" ] && continue
    rm -rf -- "$dir"
  done
}

case ${1:-} in
  deploy)
    version=${2:?Thiếu mã commit}
    [[ $version =~ ^[0-9a-f]{7,40}$ ]] || { echo "Mã commit không hợp lệ"; exit 1; }
    package="/tmp/linksnap-$version.tgz"
    target="$BASE/releases/$version"
    rm -rf "$target.new"
    mkdir "$target.new"
    tar -xzf "$package" -C "$target.new"
    rm -f "$package"
    # Chạy lại workflow của cùng một commit: thay thư mục cũ
    rm -rf "$target"
    mv "$target.new" "$target"
    touch "$target"
    activate "$version"
    prune
    ;;
  rollback)
    [ -L "$BASE/previous" ] || { echo "Chưa có bản trước để quay về"; exit 1; }
    activate "$(basename "$(readlink "$BASE/previous")")"
    ;;
  *)
    echo "Dùng: release.sh deploy <mã-commit> | rollback"
    exit 1
    ;;
esac
