# 安卓 APK（试装）

WebView 壳，打开家里的宝宝记录服务。**不影响服务器数据**，只是换一种打开方式。

## 配置地址

复制并改成你的 ECS：

```bash
cp frontend/android-server.json.example frontend/android-server.json
# 编辑为 http://公网IP:5252
```

当前试装目标：`http://39.99.33.245:5252`（写在本机 `android-server.json`，已 gitignore）。

## 用 GitHub Actions 出包（推荐）

1. 把 `experiment/commercial` 推到 GitHub  
2. Actions → **Android debug APK** → Run workflow（可改 server_url）  
3. 下载产物 `baby-tracker-debug-apk`，传到手机安装（需允许「未知来源」）

## 本机有 Android Studio 时

```bash
cd frontend
npm run android:sync
npm run android:open
# 在 Android Studio 里 Run / Build APK
```

## 说明

- 使用 **HTTP**，已开 cleartext，仅适合内测  
- 以后上 HTTPS + 域名后，改 `android-server.json` 再打一包即可  
- 家用浏览器访问不受影响  
