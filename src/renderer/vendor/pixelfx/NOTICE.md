# pixelfx

本目录收录了 [patch-gg/pixelfx](https://github.com/patch-gg/pixelfx) 的部分核心代码与特效模块，用于《问道·AI修仙》斗法界面的像素粒子演出。

- 上游版本：0.3.1
- 许可：MIT License，Copyright (c) 2026 Patch，Copyright (c) 2026 Hugo Duprez
- 部分特效改编自 Hugo Duprez 的 [Pixel Art VFX](https://www.spritefusion.com/pixel-art-vfx)（MIT）。

收录范围：

- `core/`：pixelfx 核心（帧缓冲、绘制器、粒子与光效合成）。
- `fx/fire`、`fx/ice`、`fx/lightning`、`fx/water`、`fx/melee`、`fx/holy`、`fx/shadow`、`fx/nature`、`fx/arcane` 中的 `_lib.js` 与斗法实际使用的特效文件。

未收录上游的像素角色、动作编排（act）与素材导出工具。完整许可见同目录 `LICENSE.txt`。
