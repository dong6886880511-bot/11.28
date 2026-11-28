# AI 学习搭子 · Windows 原生网站

在 Windows 上用浏览器使用小组仓库中的 Open Notebook。启动脚本复用仓库现有的 Next.js 网页、FastAPI、后台任务和 SurrealDB 数据层。四个服务在本机运行，网站入口为 [127.0.0.1:8502](http://127.0.0.1:8502/)。

## 第一次启动

准备 PowerShell 7、Git、[uv](https://docs.astral.sh/uv/getting-started/installation/)、[Node.js 22 LTS](https://nodejs.org/en/download)（包含 npm）和 [SurrealDB 2.x Windows 程序](https://github.com/surrealdb/surrealdb/releases/tag/v2.7.0)。uv 会根据仓库版本准备 Python 3.12。日常 PDF、文本和笔记的流程可从这套依赖开始。导入音视频或使用播客时另需 ffmpeg。

在仓库根目录打开 PowerShell 7，执行：

```powershell
pwsh -NoProfile -File ./study-buddy/Start-OpenNotebook.ps1
```

首次启动安装锁定的 Python 和前端依赖。更新依赖后加 `-Install`。使用便携工具时，通过 `-UvPath`、`-NodePath`、`-SurrealPath` 提供各自的可执行文件路径。等待终端显示网站地址，打开浏览器。启动器会显示服务日志目录，按 Ctrl+C 停止这次启动的服务。

如果 Windows 应用控制策略拦截 uv 下载的 Python，可使用 [Python 官方 Windows 3.12 安装包](https://www.python.org/downloads/release/python-31210/) 并通过 `-PythonPath` 提供其 `python.exe` 的绝对路径。

| 地址 | 用途 |
| --- | --- |
| `http://127.0.0.1:8502/` | 笔记本网页 |
| `http://127.0.0.1:5055/health` | 后端健康检查 |
| `http://127.0.0.1:5055/docs` | 实时 API 文档 |

## Ubuntu 或 Windows 上的 WSL2

如果 Windows 的应用控制策略拦截 Python 扩展，可在 Ubuntu 24.04（包括 WSL2）启动同一基座。把仓库克隆到 Ubuntu 的主目录，准备 Node.js 22（含 npm）、uv、SurrealDB 2.x 和 curl，在仓库根目录执行：

```bash
bash study-buddy/start-open-notebook.sh
```

Ubuntu 先用终端访问 `http://127.0.0.1:8502/` 验证启动。在配置了默认 localhost 转发的 WSL2 上，Windows 浏览器也可以访问这个地址。Linux 数据和日志默认位于 `~/.local/share/study-buddy-11.28/`，可通过 `BUDDY_DATA_DIR` 指定目录。两种运行环境分别保存复习资料和模型设置。

## 模型和验收

打开网页的 **Manage → Models**。在 DeepSeek 配置中填写你的 API Key，测试并设为默认 **Chat Model**。想使用语义检索时，可以在同一页给 **Embedding Model** 配 Ollama 本地向量模型。这样生成任务继续由 DeepSeek 处理。上传一份线代讲义后，检查资料完成解析，并用讲义问一个有明确答案的问题。 [上游模型配置](https://github.com/lfnovo/open-notebook/blob/main/docs/4-AI-PROVIDERS/index.md)

SurrealDB 数据和加密配置默认存放在 `%LOCALAPPDATA%\StudyBuddyNative\11.28-data`，可用 `-DataDirectory` 指定其他目录。仓库中的 `data/` 保留上游用于上传和聊天状态的用途。备份时保留这两处数据及加密配置。网页、API 和数据库均绑定本机地址。

这个分支提供的是用浏览器运行的完整 Open Notebook 基座和源码启动方式。后续交给 Trae 的甲线提交入口按小组分工放在 `study-buddy/index.html`。将站点放到另一台设备或线上时，需要在能启动后端的环境部署，再验证浏览器到 API 的连接。

基座采用 [Open Notebook 的 MIT 许可证](../LICENSE)。 [上游 Windows 原生运行说明](../docs/1-INSTALLATION/windows-native.md)
