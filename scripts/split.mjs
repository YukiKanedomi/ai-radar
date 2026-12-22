// 直近15号だけの data/recent.json を作る（公開時に deploy.yml が呼ぶ。コミットしない）。
// 起動時に全号（2026-12-22 で圧縮後 1.5MB）を読まずに済ませるため。15号 = 最新号＋読み残しの棚が見る過去14号
import { existsSync, readFileSync, writeFileSync } from "node:fs";
const d = JSON.parse(readFileSync("data/issues.json", "utf8"));
const status = existsSync("data/status.json") ? JSON.parse(readFileSync("data/status.json", "utf8")) : undefined;
writeFileSync("data/recent.json", JSON.stringify({ ...d, issues: d.issues.slice(0, 15), status }));
