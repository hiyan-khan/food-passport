# 护照美术素材接入规范

日期：2026-12-09（日本时间）  
状态：**RC6.4 生产使用国家章；地方特色料理章暂停收藏入口；地理分区/大洲纪念章素材接口已独立，正式素材和发放规则等待负责人确认**。

## 1. 四类收藏对象

| 收藏对象 | 稳定 ID | 素材目录 | 当前状态 |
| --- | --- | --- | --- |
| 国家及地区章 | `country:<ISO alpha-2>` | `assets/passports/stamps/` | 正常发放 |
| 地方特色料理章 | `cuisine-region:<id>` | `assets/passports/stamps/` | 暂停收藏入口；保留既有印章和位置 |
| 地理分区纪念章 | `geo-region:<id>` | `assets/passports/commemorative/regions/` | 独立接口，未启用、未设门槛 |
| 大洲纪念章 | `continent-stamp:<id>` | `assets/passports/commemorative/continents/` | 独立接口，与大洲护照册分离 |

南极洲隐藏纪念护照属于大洲护照册，不是独立纪念章。

## 2. 路径

所有路径由 `app/passport/artwork.mjs` 和 `app/passport/collections.mjs` 生成，业务代码不直接拼接：

```text
assets/passports/<continent>/emblem.webp
assets/passports/<continent>/page-01.webp … page-08.webp
assets/passports/stamps/<stable-stamp-id>-frame.webp
assets/passports/commemorative/regions/<stable-region-id>.webp
assets/passports/commemorative/continents/<continent-id>.webp
```

- 地理分区不得使用 `assets/passports/commemorative/<id>.webp` 旧路径。
- 大洲纪念章不得复用大洲护照封面或 `emblem.webp`。
- 素材文件只使用小写 ASCII、数字和连字符；不使用空格、中文文件名或版本后缀。

## 3. 文件规格

### 纪念章中央图

- 建议画布：`1024 × 1024` px，正方形。
- 透明背景 WebP 或 PNG；优先 WebP。
- sRGB，单文件建议 ≤ 300 KB。
- 安全边距：四周至少 8%，不得裁切主体。
- 只提供中央图案，不烘焙外框、纸张底色、文字、页码或阴影。
- 不在图内写国家名、分区名或语言文字；名称由应用按三语渲染。
- 不使用照片、第三方商标或未授权素材。

### 印章外框

- 建议画布：`1024 × 1024` px，透明背景。
- 外框与中央图案分开；外框不得包含中央图案。
- 外环安全边距至少 6%，适配 CSS 旋转、缩放和自然叠加。
- 同一外框可用于多枚章，但稳定 ID 不因换图改变。

### 大洲封面/徽章/内页

保持现有 `assets/passports/<continent>/` 约定；新增素材不得改变文件路径或扩展名，除非同时更新 `artwork.mjs`、构建清单和离线缓存测试。

## 4. 交付清单格式

每批素材同时提供一份清单，建议 `artwork-delivery-YYYYMMDD.json`：

```json
{
  "delivery": "2026-12-XX",
  "source": "负责人提供的原始文件说明",
  "license": "素材授权说明",
  "items": [
    {
      "kind": "geographic-region",
      "id": "southern-cone",
      "file": "regions/southern-cone.webp",
      "width": 1024,
      "height": 1024,
      "sha256": "UPPERCASE_SHA256",
      "approved": false,
      "notes": "南锥体中央图"
    }
  ]
}
```

清单中的 `id` 必须与 `app/passport/collections.mjs` 的稳定 ID 一致。未登记的 ID 不得先接入页面。

## 5. 当前待交付范围

- 亚洲、非洲、欧洲、北美洲：已完成 25 枚中央图案，但最终分区 ID、国家映射和文件对应关系仍待负责人提供。
- 南美洲：北部南美、安第斯、东部南美、圭亚那地区、南锥体五分区。
- 大洋洲：澳新、美拉尼西亚、密克罗尼西亚、波利尼西亚四分区。
- 亚洲补充：高加索。
- 大洲纪念章：亚洲、欧洲、非洲、北美洲、南美洲、大洋洲六枚。
- 地方特色料理章：暂停收藏入口；可继续准备素材，但不得在暂停期间新增发放或补发。

南美国家列表只是美术规划草稿，`approved: false`，不得用于餐厅解析、国家归属或地图。最终分区表和国家映射由负责人统一确认后再登记。

## 6. 接入流程

1. 负责人交付素材和清单。
2. 核对文件名、稳定 ID、透明通道、尺寸、安全边距、SHA-256。
3. 更新 `collections.mjs` 的登记项和 `artwork-delivery` 清单；未批准项保持 `approved: false`。
4. 生成 contact sheet，逐枚检查缩略图、全尺寸和深色/浅色背景。
5. 运行：
   ```text
   node scripts/validate-data.mjs
   node --test
   node scripts/build-restricted.mjs
   node node_modules/vitest/vitest.mjs run --config vitest.built.config.mjs
   ```
6. 在 WebKit/Chromium 390×844 和桌面检查：印章叠加、翻页、缩放、离线、缓存更新。
7. 记录素材版本、文件 SHA-256、构建号、验收人；未部署前不宣称正式上线。
8. 负责人批准后，随下一次受控部署发布。

## 7. 版本与回滚

- 稳定 ID 永不因换图改变；用户 `awards`、`placements` 不迁移。
- 替换素材时保留上一版文件和 SHA-256，记录替换原因。
- 如需回滚，恢复上一版二进制和清单，重新构建；不要删除用户记录。
- 离线缓存按构建版本更新；素材路径变化必须同步 Service Worker 清单和 `test:built`。

## 8. 验收标准

- 透明背景无白边、黑边或纸张底色；
- 中心图案居中，四周安全边距一致；
- 外框与中央图独立，缩放后不模糊、不裁切；
- 印章在护照页任意位置叠加自然，不遮挡关键文字；
- 三语下不依赖图内文字；
- 离线重开仍显示；
- 不改变现有地理分类、国家归属或地图；
- 不使用未经审核或 AI 生成的替代素材冒充负责人正式素材。
