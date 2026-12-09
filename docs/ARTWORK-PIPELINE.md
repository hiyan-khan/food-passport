# 护照美术素材接入规范

状态：**RC6.3 生产使用国家章；地方特色料理章暂停收藏入口；地理分区/大洲纪念章素材接口已独立，正式素材和发放规则等待负责人确认**。

## 1. 路径与职责

所有素材路径集中在 `app/passport/artwork.mjs`，业务逻辑通过 helper 读取，不直接拼接路径：

- 大洲封面/徽章：`assets/passports/<continent>/emblem.webp`
- 内页水印：`assets/passports/<continent>/page-01.webp` … `page-08.webp`
- 印章外框预留：`assets/passports/stamps/<stable-stamp-id>-frame.webp`
- 地理分区纪念章中央图：`assets/passports/commemorative/regions/<stable-region-id>.webp`
- 大洲纪念章中央图：`assets/passports/commemorative/continents/<continent-id>.webp`

当前使用已审核的占位素材；未提供的正式图不会自动生成或替换。

## 2. 稳定 ID

- 大洲 ID：`asia`、`europe`、`africa`、`north-america`、`south-america`、`oceania`、`antarctica`。
- 国家及地区印章 ID：`country:<ISO alpha-2>`。
- 地方特色料理印章 ID：`cuisine-region:<cuisine-region-id>`；暂停期间不改 ID。
- 地理分区纪念章 ID：`geo-region:<stable-region-id>`；**不得复用** `cuisine-region:`。
- 大洲纪念章 ID：`continent-stamp:<continent-id>`；**不得复用**大洲护照册 ID。
- 印章 ID 与用户 `awards`、`placements` 绑定；更换图片不得修改 ID。

## 3. 替换流程

1. 负责人提供透明背景、统一画布的正式素材。
2. 保持文件路径与扩展名不变，或同时更新 `artwork.mjs` 与构建清单。
3. 运行 `pnpm run data:build`、`pnpm run test:built` 和浏览器测试。
4. 检查所有七册封面、56 张内页、印章叠加、缩放、离线缓存。
5. 旧用户记录不需要迁移；图片替换不改变印章 ID 或位置。

## 4. 视觉约束

- 透明 PNG/WebP；不要烘焙纸张底色。
- 统一安全边距，印章外框与中央图案分别独立。
- 响应式缩放由 CSS 完成，素材不写死像素尺寸。
- 不使用未审核素材覆盖现有资产。

## 5. 当前限制

- `stampFramePath`、`geographicRegionCommemorativePath`、`continentCommemorativePath` 已预留，但正式文件尚未接入渲染。
- 地理分区纪念章与大洲纪念章只建立接口，未设定发放门槛。
- 地方特色料理章暂停收藏入口；已有印章和已盖位置继续保留。
- 当前印章视觉使用 CSS 主题占位；不得把占位视觉声称为正式美术。
