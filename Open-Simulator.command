#!/bin/zsh
cd "${0:A:h}"
open -a 'Google Chrome' "$PWD/dist/Campus-Flow-Lab.html" || open "$PWD/dist/Campus-Flow-Lab.html"
