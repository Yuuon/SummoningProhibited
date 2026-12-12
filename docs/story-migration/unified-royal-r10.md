# 王道 R10 双协议统一隔离验收

父提交 `9504aba32bd2318bb2b4aea56679a5ea0050d86a`。统一隔离目录由 55 条完整线增至 56 条，独立局部参照仍为 2 条。真实入口为 `/unified/?row=royal-mandate.r10`，本行绑定 `system-exploration/unified-6`。

原表 `C10:I10`，固定原包 `royal-mandate-r10-pack.json` 的 SHA-256 为 `cf2b39c60a248ccdda59eca0445dd9ac4bfa62e582d37fc4d52eaba940647cc1`。生产保留 11 个动作、6 条边和 9 个短拍。台账协议顺序为 `accept, agree`，源动作顺序为 `agree, accept`。生产按协议 ID 连接原条件、行动来源、回执和结果。单最优由源 `tier=optimal` 选定。

| 路线 | 实际回执依据 | 同意／手动送还修订 | 旧、新耗时／分 |
| --- | --- | --- | --- |
| `agree` 实情 | 修订 4 在 `site1/point-site1-3` 查实 `truth`，修订 8 在 `site2/point-site2-3` 核验 `safe`。 | 9／10 | 9／104 |
| `accept` 陈述 | 修订 6 开谈，修订 7 在 `site2/subject` 做出 `fake`，修订 8 在 `site2/point-site2-3` 核验 `safe`。 | 9／10 | 9／84 |

两份回执绑定协议、本人、地点及每项依据的真实修订。陈述仍为 `claim`，另附前序开谈修订。Chrome 从隔离目录分别完成两线，同意前、同意后、归档后关页续读。取消送还后可继续由本人回执执行原 0 时送还。评分画布保留评价、实际耗时和预算。改变内部基准不改变可见输出。欲望 R04 的原 D3 浏览器对照同样通过。

固定旧 `legacy-v03/1` 与候选 Node 对照覆盖先验安全再开谈、先核安全再陈述，以及开谈后回查实情。最后一线为 11 时、100 分。两线互斥，缺安全或路线依据时，协议保持原缺项提示。开谈后直接施压的拒绝档在 7 时冷读，无法再取得同意或送还。在错热点调查所得同名陈述，以及开谈前在本人热点取得的同名陈述，均无法充作行动依据。专项还拒绝错协议或目标、重复操作、改绑和篡改来源修订。

两份协议均可从 30 时开始，在 31 时取得本人同意并手动送还，分别得 60、40 分。从 31 时开始则在 32 时失败，冷续无同意回执。原 55 案和 2 个局部参照的固定绑定、档槽键、包字节及来源映射逐项相同。两项局部档和旧 `unified-5` 公开档定向冷续。欲望 R04 的两份原手续在 Node 上分别复跑为 19 时、70 分和 20 时、88 分，回执引用手续修订 15、17。

本批只登记王道 R10，正式目录增量为 0。浏览器专项为王道 R10 两线及欲望 R04 安置线。双最优评分及其他案例的手续属于后续范围。

## 固定产物

| 产物 | SHA-256 |
| --- | --- |
| 案包 | `11e6668fa1a7b52b5f19a182915b8b69268121b098a62ef447d6b2276a3cee98` |
| 来源映射 | `2fe76bd7f9b4a5d42bd2fa2f3893a53182529a31a52d240af3b20fc289be3cb1` |
| Bundle | `a8a081b9be49583aec07b58705452f4b1670d9b8e5eafbabc1cf6e4a7306ec87` |
| 统一清单 | `8cb0d27addd3d828bb96df0132f5883b9a4cd8d5c6d6fa290c1a40eebd62faa7` |
| 运行时清单 | `8f481c3e4248a84fe0e5c9bdb8eb51a6cece80cefe19e0a967da331824e3e208` |

## 复跑

从桌面隔离工作树运行。`CANDIDATE_DATA` 指向只读的候选数据目录，为 `PLAYWRIGHT_MODULE` 和 `CHROME` 指定绝对路径。浏览器验收会核对真实请求的运行时文件摘要。

```sh
qa_root=$(mktemp -d "${TMPDIR:-/private/tmp}/royal-r10.XXXXXXXX")
trap '/bin/rm -rf "$qa_root"' EXIT
export TMPDIR="$qa_root"
mkdir "$qa_root/reference" "$qa_root/baseline" "$qa_root/legacy"
git archive c50b6732462859b19f5c7b1242f884dbd458be6c dist docs test/fixtures/trace-camera.json test/fixtures/calibration.json |
  tar -xf - -C "$qa_root/reference"
git archive 9504aba32bd2318bb2b4aea56679a5ea0050d86a dist tools docs | tar -xf - -C "$qa_root/baseline"
git archive e6e1a54b9553ea341e80f2969c397cb11b488cdc dist tools/fixed-case | tar -xf - -C "$qa_root/legacy"
node "$qa_root/baseline/tools/unified/build.mjs" "$qa_root/build-55" "$CANDIDATE_DATA" "$qa_root/reference"
node tools/unified/build.mjs "$qa_root/build-56" "$CANDIDATE_DATA" "$qa_root/reference"
node tools/unified/verify-royal-r10.mjs "$qa_root/build-56" "$qa_root/build-55" "$qa_root/legacy" "$CANDIDATE_DATA"
node tools/unified/verify.mjs "$qa_root/build-56" "$qa_root/node.json" royal-mandate.r10 desire.r04
node tools/unified/verify-browser.mjs "$qa_root/build-56" "$PLAYWRIGHT_MODULE" "$CHROME" "$qa_root/node.json" "$qa_root/chrome.json"
```
