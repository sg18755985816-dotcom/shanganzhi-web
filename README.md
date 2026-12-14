# 上岸志 · 网页版

iOS 版（`shanganzhi-ios`）的网页版前端：专项训练、历年套卷、系统架构师、错题本四个 Tab，
与 iOS 版共用同一后端，题库 / 进度 / 错题实时同步。

纯静态站点，无构建步骤：`index.html` + `styles.css` + `app.js` + PWA（`manifest.webmanifest` / `sw.js` / `icon.svg`）。

## API 约定

- 前端默认同源调用相对路径 `/api/*`，题目图片相对路径也按同源拼接。
- 后端（`http://124.70.89.149:8080`）**没有返回 CORS 头**，所以不能把静态页放到别的域名再跨源直连后端，
  必须同源部署：静态页和 `/api` 反代在同一域名/端口下。
- 设置页里可以改服务器地址（或 URL 加 `?api=http://host:port`）做本地测试，
  但跨源时浏览器会因 CORS 拦截，仅适合后端将来加了 CORS 头或本地反代的场景。

## 部署方式（独立端口，不覆盖现有 8080 旧 PWA）

推荐：nginx 监听一个新端口（如 8081），静态文件指向本目录，`/api/` 和题目图片路径反代到现有后端 8080。
题目图片在后端根路径下（如 `/90-图片/...`），所以除了 `/api/`，图片路径也要反代；
最省事的做法是：静态文件精确匹配优先，其余全部反代到 8080。

```nginx
server {
    listen 8081;
    server_name _;
    root /opt/shanganzhi-web;
    index index.html;

    # 静态前端
    location = /            { try_files /index.html =404; }
    location ~* ^/(index\.html|styles\.css|app\.js|sw\.js|manifest\.webmanifest|icon\.svg)$ {
        try_files $uri =404;
        add_header Cache-Control "no-cache";
    }

    # API 与题目图片等其余路径，全部反代到现有后端
    location / {
        proxy_pass http://127.0.0.1:8080;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        # 登录口令走 Cookie，必须透传
        proxy_pass_header Set-Cookie;
    }
}
```

部署步骤（示例，未实际执行）：

```bash
sudo mkdir -p /opt/shanganzhi-web
sudo cp -r index.html styles.css app.js sw.js manifest.webmanifest icon.svg /opt/shanganzhi-web/
# 把上面的 server 块写入 /etc/nginx/conf.d/shanganzhi-web.conf
sudo nginx -t && sudo systemctl reload nginx
# 云服务器安全组放行 8081 端口后，浏览器打开 http://<服务器IP>:8081
```

### 没有 nginx 时的备选：python 静态服务 + 反代

纯 `python3 -m http.server` 只能发静态文件、不能反代 `/api`，跨源会被 CORS 拦。
可用一个小反代进程托管，或用 systemd 跑 caddy：

```ini
# /etc/systemd/system/shanganzhi-web.service（caddy 示例）
[Unit]
Description=ShangAnZhi Web
After=network.target

[Service]
ExecStart=/usr/bin/caddy run --config /opt/shanganzhi-web/Caddyfile
Restart=on-failure

[Install]
WantedBy=multi-user.target
```

```caddyfile
# /opt/shanganzhi-web/Caddyfile
:8081 {
    root * /opt/shanganzhi-web
    @static path / /index.html /styles.css /app.js /sw.js /manifest.webmanifest /icon.svg
    handle @static {
        file_server
    }
    handle {
        reverse_proxy 127.0.0.1:8080
    }
}
```

## 本地测试

```bash
cd shanganzhi-web
python3 -m http.server 8000
# 页面能打开，但 /api 会 404（无反代）；验证接口结构可直接 curl 后端
curl http://124.70.89.149:8080/api/health
```

完整联调建议本地起一个反代（nginx/caddy 同上配置，端口换成本地端口）再打开页面。

## 功能对齐情况

已实现：登录口令门、专项三级考点树/搜索/关键词刷、组卷配置（模式/题量/抽题范围/顺序/考区/年份/关键词）、
精练/背题/限时模考、单题计时与超时变色、图形题 2×2 图片选项、图片点击放大、结构化解析卡片
（最快解法/审题模型/官方解析/分步推理/母题归纳/同类特征/易错避坑）、答题卡、标记、收藏入错题本、
结算报告与再来一组避开已刷题、套卷搜索/年份/完整卷筛选与继续上次、套卷断点进度/背题切换/模块快跳/清空重做、
架构师 13 章与题源筛选、错题本双轨（行测/架构师）/四种筛选/盲做重测/四级掌握度复习/错因标签与笔记、
深浅色与字号设置、PWA 添加到主屏幕。

与 iOS 版的差距：无震动反馈的精细区分（仅简单 vibrate）、无图片本地缓存清理、
公式图深色模式用 CSS 反色近似、套卷无整卷计时器。
