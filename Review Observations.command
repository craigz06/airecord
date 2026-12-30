#!/bin/zsh
cd "$(dirname "$0")" && python3 review.py
echo; read -k1 "?Press any key to close."
