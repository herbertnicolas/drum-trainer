@echo off
rem Uses Node.js and the caches on D:\ in this window only, leaving the rest of Windows alone.
set "PATH=D:\dev\nodejs;%PATH%;D:\dev\git\cmd"
set "npm_config_cache=D:\dev\cache\npm"
set "npm_config_prefix=D:\dev\npm-global"
set "electron_config_cache=D:\dev\cache\electron"
set "ELECTRON_BUILDER_CACHE=D:\dev\cache\electron-builder"
set "TEMP=D:\dev\temp"
set "TMP=D:\dev\temp"
