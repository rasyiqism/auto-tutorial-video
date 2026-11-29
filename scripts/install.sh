#!/usr/bin/env sh
set -eu

SCRIPT_DIR=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
SOURCE_DIR=$(dirname "$SCRIPT_DIR")
PROJECT_ROOT=$PWD
ACTION=install

while [ "$#" -gt 0 ]; do
  case "$1" in
    --uninstall) ACTION=uninstall ;;
    --project-root) PROJECT_ROOT=$2; shift ;;
    --help)
      echo "Usage: sh scripts/install.sh [--project-root <dir>] [--uninstall]"
      exit 0
      ;;
    *) echo "Unknown argument: $1" >&2; exit 1 ;;
  esac
  shift
done

for relative in ".agents/skills/auto-tutorial-video" ".claude/skills/auto-tutorial-video"; do
  destination="$PROJECT_ROOT/$relative"
  mkdir -p "$(dirname "$destination")"

  if [ "$ACTION" = "uninstall" ]; then
    if [ -L "$destination" ]; then
      target=$(readlink "$destination")
      if [ "$target" = "$SOURCE_DIR" ]; then
        rm "$destination"
        echo "Removed $destination"
      else
        echo "Skipped $destination (not linked to $SOURCE_DIR)" >&2
      fi
    elif [ -e "$destination" ]; then
      echo "Skipped $destination (not a symlink)" >&2
    fi
    continue
  fi

  if [ -L "$destination" ]; then
    target=$(readlink "$destination")
    if [ "$target" = "$SOURCE_DIR" ]; then
      echo "Already installed: $destination"
    else
      echo "Skipped $destination (points to $target)" >&2
    fi
  elif [ -e "$destination" ]; then
    echo "Skipped $destination (path exists and is not a symlink)" >&2
  else
    ln -s "$SOURCE_DIR" "$destination"
    echo "Installed $destination"
  fi
done
