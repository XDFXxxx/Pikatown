#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
皮卡堂家具图鉴 · 官方数据构建脚本
==================================
数据来源：皮卡堂官方资源站 web.picatown.com
  - config/furniConfig.json   家具配置
  - config/decoConfig.json    墙纸 / 地板 / 门
  - config/propConfig.json    名称、描述、价格、可交易
  - config/furniMotionConfig.json 动画配置
  - release/res/resource_list_*.txt 资源清单

流程：
  1. 解析官方配置，合并出「有官方缩略图」的家具条目
  2. 并发下载家具 zip，解出缩略图（symbols/1.png 区域）保存为 PNG
  3. 生成 data.js（含拼音/首字母，供前端搜索索引使用）

用法：
  python3 tools/build_catalog.py --limit 200     # 小样本试跑
  python3 tools/build_catalog.py                 # 全量下载
  python3 tools/build_catalog.py --no-download   # 只重建 data.js（图片已存在）
"""

import argparse
import hashlib
import io
import json
import os
import re
import sys
import threading
import time
import zipfile
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path
from urllib.parse import quote

import requests
from requests.adapters import HTTPAdapter
from urllib3.util.retry import Retry
from PIL import Image
from pypinyin import lazy_pinyin, Style

BASE = "https://web.picatown.com"
RESLIST_NAME = "resource_list_29329_202612091805.txt"
RESLIST_URL = f"{BASE}/release/res/{RESLIST_NAME}"

ROOT = Path(__file__).resolve().parent.parent
ASSETS = ROOT / "assets" / "furni"
CACHE = Path("/tmp/pika-build")
REPORT = ROOT / "tools" / "build-report.json"
UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36"

# 官方代码前缀 -> 图鉴分类
# 前 21 个沿用皮卡堂工坊的官方分类命名，其余按语义归并
CATEGORY_MAP = {
    "bat": "卫浴",
    "bed": "床",
    "bad": "床",
    "blo": "玩具",
    "toy": "玩具",
    "cab": "柜子",
    "cad": "柜子",
    "she": "柜子",
    "sha": "柜子",
    "sto": "柜子",
    "cha": "椅子",
    "tab": "桌子",
    "teb": "桌子",
    "dec": "装饰品",
    "con": "装饰品",
    "hol": "装饰品",
    "spe": "装饰品",
    "com": "装饰品",
    "pos": "装饰品",
    "pre": "装饰品",
    "wed": "装饰品",
    "mah": "装饰品",
    "pas": "装饰品",
    "door": "门",
    "ele": "家电",
    "tel": "家电",
    "kit": "厨房",
    "coo": "厨房",
    "foo": "厨房",
    "lig": "灯饰",
    "lux": "奢侈品",
    "pla": "植物",
    "for": "植物",
    "fbu": "植物",
    "tre": "植物",
    "far": "植物",
    "rug": "地毯",
    "tug": "地毯",
    "che": "礼盒",
    "cot": "牧场",
    "hom": "牧场",
    "bro": "牧场",
    "fee": "牧场",
    "fod": "牧场",
    "hay": "牧场",
    "tro": "牧场",
    "dru": "牧场",
    "wis": "牧场",
    "tile": "地板",
    "wal": "墙面",
    "wall": "墙面",
    "pal": "墙面",
    "phf": "墙面",
    "win": "窗户",
    "wa0": "窗户",
    "all": "全部",
}

CATEGORY_ORDER = [
    "全部", "装饰品", "椅子", "桌子", "柜子", "床", "卫浴", "地毯", "灯饰",
    "窗户", "墙面", "植物", "玩具", "厨房", "家电", "礼盒", "牧场", "门",
    "地板", "其他",
]

# 旧版名称 -> 官方名称的搜索别名
NAME_ALIASES = {
    "羊驼超商购物车": "羊驼超市购物车",
}

# 代码前缀分类有明显偏差的经典家具，按原图鉴语义修正
CATEGORY_OVERRIDES = {
    "汪星面包屋壁炉": "墙面",
    "朝朝暮暮储物柜": "柜子",
    "萌兔热气球": "装饰品",
    "宅在床玩本本": "床",
    "防御正面矿墙": "墙面",
    "海绵宝宝云朵床": "床",
    "午后学习桌": "桌子",
    "秋天游乐场街道": "地毯",
    "蓝色数字0": "装饰品",
    "花园小黑屋": "装饰品",
    "情迷秋意护栏": "装饰品",
    "羊驼超商购物车": "装饰品",
    "黄色灯笼": "灯饰",
    "仲夏浅池海鸥": "卫浴",
    "星夜森林星雨": "墙面",
}

CUSTOM_ITEMS = [
    {
        "code": "custom-rabbit-window",
        "name": "兔兔船长海景窗",
        "category": "窗户",
        "tags": ["交易", "动画"],
        "desc": "推开窗就是一片会发光的浅海，兔兔船长每天清晨都会从窗前驶过，甲板上晾着胡萝卜。",
        "obtain": "旧版自定义条目 · 官方库中暂无同名家具",
        "palette": {"a": "#8fb8e0", "b": "#ffffff", "c": "#d6f0fb", "d": "#7fc4ef", "e": "#ffb3c7"},
        "rows": [
            ".....ee..ee.....",
            ".....ee..ee.....",
            "..aaaaaaaaaaaa..",
            "..abbbbbbbbbba..",
            "..abccbbbbccba..",
            "..abccbbbbccba..",
            "..abccccccccba..",
            "..abddddddddba..",
            "..abddddddddba..",
            "..abddddddddba..",
            "..abbbbbbbbbba..",
            "..abbbbbbbbbba..",
            "..aaaaaaaaaaaa..",
            "................",
            "................",
            "................",
        ],
    }
]

SESSION_LOCAL = threading.local()


def session():
    if not hasattr(SESSION_LOCAL, "s"):
        s = requests.Session()
        retry = Retry(total=4, backoff_factor=0.35, status_forcelist=[429, 500, 502, 503, 504])
        adapter = HTTPAdapter(max_retries=retry, pool_connections=32, pool_maxsize=32)
        s.mount("https://", adapter)
        s.mount("http://", adapter)
        s.headers.update({"User-Agent": UA, "Accept": "*/*"})
        SESSION_LOCAL.s = s
    return SESSION_LOCAL.s


def fetch_bytes(url, timeout=40):
    r = session().get(url, timeout=timeout)
    r.raise_for_status()
    return r.content


def fetch_json_cached(key):
    CACHE.mkdir(parents=True, exist_ok=True)
    path = CACHE / key
    if path.exists() and path.stat().st_size > 0:
        return json.loads(path.read_text(encoding="utf-8-sig"))
    return None


def save_json(key, data):
    CACHE.mkdir(parents=True, exist_ok=True)
    (CACHE / key).write_text(json.dumps(data, ensure_ascii=False), encoding="utf-8")


def load_reslist():
    path = CACHE / RESLIST_NAME
    if not path.exists():
        print(f"[reslist] 下载 {RESLIST_URL}")
        path.write_text(fetch_bytes(RESLIST_URL).decode("utf-8", "replace"), encoding="utf-8")
    mapping = {}
    for line in path.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line or "," not in line:
            continue
        key, md5 = line.split(",", 1)
        mapping[key.strip()] = md5.strip()
    print(f"[reslist] {len(mapping)} 条资源")
    return mapping


def load_config(name, reslist):
    key = f"config/{name}"
    if key not in reslist:
        raise SystemExit(f"资源清单里没有 {key}")
    local = CACHE / name
    if local.exists() and local.stat().st_size > 0:
        return json.loads(local.read_text(encoding="utf-8-sig"))
    url = f"{BASE}/release/res/config/{reslist[key]}_{name}"
    print(f"[config] 下载 {name}")
    data = json.loads(fetch_bytes(url).decode("utf-8-sig"))
    save_json(name, data)
    return data


def zip_kind(code):
    if code.startswith("door"):
        return "door"
    if code.startswith("wall"):
        return "wall"
    if code.startswith("tile"):
        return "tile"
    return "furni"


def zip_folder(kind):
    return {"door": "door", "wall": "wall", "tile": "floor", "furni": "furni"}[kind]


def category_of(code):
    kind = zip_kind(code)
    if kind == "tile":
        return "地板"
    if kind in ("wall", "door"):
        return CATEGORY_MAP[kind]
    return CATEGORY_MAP.get(code[:3].lower(), "其他")


def action_label(behaviour):
    if not behaviour:
        return ""
    parts = str(behaviour).replace("|", " ").split()
    for part in parts:
        if re.search(r"[\u4e00-\u9fff]", part):
            return part
    return ""


def price_text(coin, dollar):
    parts = []
    if coin:
        parts.append(f"{coin} 金币")
    if dollar:
        parts.append(f"{dollar} 金卡")
    return " / ".join(parts)


def build_items(furni, deco, prop, motions, reslist):
    prop_by_type = {x["type"]: x for x in prop if "type" in x}
    tags = [0, 1, 2, 4]  # 交易 / 互动 / 动画 bit
    seen = set()
    items = []
    missing_zip = 0
    no_prop = 0

    sources = [(raw, False) for raw in furni] + [(raw, True) for raw in deco]
    for raw, is_deco in sources:
        code = str(raw.get("code") or "").strip()
        if not code or code in seen:
            continue
        seen.add(code)

        p = prop_by_type.get(raw.get("type"))
        if not p:
            no_prop += 1
            continue
        if is_deco:
            if p.get("classID") not in (1, 3):
                continue
        elif p.get("classID") != 1:
            continue

        kind = zip_kind(code)
        zip_path = f"{zip_folder(kind)}/{code}.zip"
        md5 = reslist.get(zip_path)
        if not md5:
            missing_zip += 1
            continue

        name = str(p.get("name") or "").strip()
        if not name:
            name = code
        desc = str(p.get("description") or "").strip() or name
        category = CATEGORY_OVERRIDES.get(name) or category_of(code)
        tradeable = bool(p.get("tradeable"))
        behaviour = str(raw.get("behaviour") or "").strip()
        animation = str(raw.get("animation") or "").strip()
        has_anim = bool(animation) and animation != "0"

        mask = 0
        if tradeable:
            mask |= 1
        if behaviour:
            mask |= 2
        if has_anim:
            mask |= 4

        coin = p.get("coin") or 0
        dollar = p.get("dollar") or 0
        if coin or dollar:
            obtain = "官方商城 / 活动获取"
        else:
            obtain = "活动 / 任务获取" if tradeable else "不可交易"

        items.append({
            "code": code,
            "name": name,
            "category": category,
            "mask": mask,
            "desc": desc,
            "obtain": obtain,
            "zip": zip_path,
            "md5": md5,
            "w": max(1, int(raw.get("gridW") or 1)),
            "h": max(1, int(raw.get("gridH") or 1)),
            "coin": coin,
            "dollar": dollar,
            "tradeable": tradeable,
            "action": action_label(behaviour),
            "animation": has_anim,
            "motion": animation if has_anim else "",
            "kind": kind,
            "dir": int(raw.get("direction") or 1),
            "usage": raw.get("usage"),
            "position": raw.get("position"),
            "alias": NAME_ALIASES.get(name, ""),
            "custom": False,
        })

    print(f"[items] 合并 {len(items)} 条；无资源包 {missing_zip} 条；无属性 {no_prop} 条")
    return items


def thumb_path(code):
    folder = code[:3].lower() if not code.startswith(("door", "wall", "tile")) else (
        "door" if code.startswith("door") else "wall" if code.startswith("wall") else "tile"
    )
    return ASSETS / folder / f"{code}.png"


def fetch_thumb(item):
    code = item["code"]
    if item.get("custom"):
        return code, True, "custom"

    path = thumb_path(code)
    if path.exists() and path.stat().st_size > 32:
        return code, True, "cached"

    zip_path = item["zip"]
    folder, base = zip_path.split("/", 1)
    url = f"{BASE}/release/res/{folder}/{item['md5']}_{base}"
    try:
        data = fetch_bytes(url, timeout=45)
        with zipfile.ZipFile(io.BytesIO(data)) as z:
            names = set(z.namelist())
            symbol = None
            is_fallback = False
            if "data.json" in names:
                meta = json.loads(z.read("data.json").decode("utf-8-sig"))
                symbols = meta.get("symbols", [])
                for sym in symbols:
                    if str(sym.get("className", "")).lower() == (code + "s").lower():
                        symbol = sym
                        break
                if not symbol:
                    with_alpha = [s for s in symbols if s.get("path") and s.get("alpha")]
                    if with_alpha:
                        symbol = with_alpha[0]
                        is_fallback = True
                    else:
                        with_path = [s for s in symbols if s.get("path")]
                        if with_path:
                            symbol = with_path[-1]
                            is_fallback = True

            preferred = []
            if symbol and symbol.get("path"):
                preferred.append(symbol["path"])
            preferred += ["symbols/1.png", "symbols/1.jpg", "symbols/1.jpeg", "symbols/1.webp"]

            if "atlas_map.json" in names:
                amap = json.loads(z.read("atlas_map.json").decode("utf-8-sig"))
                key = next((k for k in preferred if k in amap), None)
                if not key:
                    key = next((k for k, v in amap.items() if k.lower().endswith("s.png")), None)
                if not key:
                    return code, False, "no thumbnail symbol in atlas"
                region = amap[key]
                atlas = Image.open(io.BytesIO(z.read(region["atlas"]))).convert("RGBA")
                x, y, w, h = region["x"], region["y"], region["w"], region["h"]
                if w <= 0 or h <= 0 or x + w > atlas.width or y + h > atlas.height:
                    return code, False, "bad atlas region"
                img = atlas.crop((x, y, x + w, y + h))

                alpha_key = symbol.get("alpha") if symbol else None
                if alpha_key and alpha_key in amap:
                    ar = amap[alpha_key]
                    alpha_atlas = Image.open(io.BytesIO(z.read(ar["atlas"]))).convert("L")
                    ax, ay, aw, ah = ar["x"], ar["y"], ar["w"], ar["h"]
                    if aw > 0 and ah > 0 and ax + aw <= alpha_atlas.width and ay + ah <= alpha_atlas.height:
                        mask = alpha_atlas.crop((ax, ay, ax + aw, ay + ah)).resize(img.size)
                        img.putalpha(mask)
                if is_fallback:
                    bbox = img.getbbox()
                    if bbox:
                        img = img.crop(bbox)
            else:
                key = next((k for k in preferred if k in names), None)
                if not key:
                    return code, False, "no thumbnail entry"
                img = Image.open(io.BytesIO(z.read(key))).convert("RGBA")

        path.parent.mkdir(parents=True, exist_ok=True)
        img.save(path, "PNG", optimize=True)
        return code, True, "ok"
    except Exception as exc:
        return code, False, f"{type(exc).__name__}: {exc}"


def download_all(items, workers, limit=None):
    todo = items[:limit] if limit else items
    print(f"[download] {len(todo)} 条，{workers} 线程")
    ok = fail = 0
    failures = []
    t0 = time.time()
    with ThreadPoolExecutor(max_workers=workers) as pool:
        futures = {pool.submit(fetch_thumb, it): it for it in todo}
        for n, fut in enumerate(as_completed(futures), 1):
            code, success, msg = fut.result()
            if success:
                ok += 1
            else:
                fail += 1
                failures.append({"code": code, "error": msg})
            if n % 200 == 0 or n == len(todo):
                rate = n / max(0.001, time.time() - t0)
                print(f"  {n}/{len(todo)} ok={ok} fail={fail} {rate:.1f}/s")
    print(f"[download] 完成 ok={ok} fail={fail}，用时 {time.time()-t0:.1f}s")
    return failures


def load_thumb_hash(code):
    path = thumb_path(code)
    if not path.exists():
        return ""
    return hashlib.sha1(path.read_bytes()).hexdigest()


def make_svg_data_uri(palette, rows):
    width = 16
    rects = []
    for y, row in enumerate(rows):
        x = 0
        while x < len(row):
            ch = row[x]
            if ch == "." or ch not in palette:
                x += 1
                continue
            run = 1
            while x + run < len(row) and row[x + run] == ch:
                run += 1
            rects.append(
                f'<rect x="{x}" y="{y}" width="{run}" height="1" fill="{palette[ch]}"/>'
            )
            x += run
    svg = (
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" width="128" height="128" '
        f'shape-rendering="crispEdges">{"".join(rects)}</svg>'
    )
    return "data:image/svg+xml;charset=utf-8," + quote(svg, safe="~()*!.'")


def build_data_js(items, out_path):
    # 去重：同名 + 同一张缩略图 -> 合并
    seen = {}
    deduped = []
    merged = 0
    for item in items:
        h = load_thumb_hash(item["code"]) if not item["custom"] else "custom"
        key = (item["name"], h)
        if h and key in seen and not item["custom"]:
            merged += 1
            continue
        seen[key] = True
        deduped.append(item)

    # 分类统计
    counts = {}
    for item in deduped:
        counts[item["category"]] = counts.get(item["category"], 0) + 1
    cats = [{"name": c, "count": counts[c]} for c in CATEGORY_ORDER if c in counts]
    for c, n in counts.items():
        if c not in CATEGORY_ORDER:
            cats.append({"name": c, "count": n})

    # 保持官方 furniConfig / decoConfig 的原始顺序，作为“默认排序”

    rows = []
    for item in deduped:
        if item["custom"]:
            img = item["image"]
        else:
            img = "assets/furni/" + str(thumb_path(item["code"]).relative_to(ROOT / "assets" / "furni")).replace(os.sep, "/")
        name = item["name"]
        py = " ".join(lazy_pinyin(name)).lower()
        ini = "".join(lazy_pinyin(name, style=Style.FIRST_LETTER)).lower()
        alias = item.get("alias") or ""
        if alias:
            py += " " + " ".join(lazy_pinyin(alias)).lower()
            ini += " " + "".join(lazy_pinyin(alias, style=Style.FIRST_LETTER)).lower()
        rows.append({
            "c": item["code"],
            "n": name,
            "g": item["category"],
            "t": item["mask"],
            "d": item["desc"],
            "o": item["obtain"],
            "i": img,
            "w": item["w"],
            "h": item["h"],
            "p": [item["coin"], item["dollar"]],
            "a": alias,
            "y": py,
            "z": ini,
            "k": item["kind"],
            "v": item.get("action") or "",
            "x": 1 if item["custom"] else 0,
        })

    meta = {
        "generated": time.strftime("%Y-%m-%dT%H:%M:%S%z"),
        "source": "皮卡堂官方资源站 web.picatown.com",
        "resourceList": RESLIST_NAME,
        "total": len(rows),
        "merged": merged,
        "categories": cats,
        "tags": ["交易", "互动", "动画"],
    }

    body = json.dumps(rows, ensure_ascii=False, separators=(",", ":"))
    text = (
        "/* 皮卡堂家具图鉴 · 官方数据（由 tools/build_catalog.py 生成）\n"
        "   数据来源：web.picatown.com 官方 furniConfig / decoConfig / propConfig\n"
        "   缩略图版权归皮卡堂官方所有，仅供本地学习与展示，请勿公开分发。\n"
        "   字段：c 代码 / n 名称 / g 分类 / t 标签位 / d 描述 / o 获取 / i 图片\n"
        "        w,h 占地 / p [金币,金卡] / a 别名 / y 全拼 / z 首字母 / k 类型 / v 互动动作 / x 自定义 */\n"
        f"window.PIKA_META = {json.dumps(meta, ensure_ascii=False, separators=(',', ':'))};\n"
        f"window.PIKA_FURNITURE = {body};\n"
    )
    out_path.write_text(text, encoding="utf-8")
    print(f"[data] 写入 {out_path}，{len(rows)} 条，{out_path.stat().st_size/1024/1024:.2f} MB（合并重复 {merged} 条）")
    return meta


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--limit", type=int, default=0, help="只处理前 N 条，用于试跑")
    parser.add_argument("--workers", type=int, default=16)
    parser.add_argument("--no-download", action="store_true")
    args = parser.parse_args()

    ASSETS.mkdir(parents=True, exist_ok=True)

    reslist = load_reslist()
    furni = load_config("furniConfig.json", reslist)
    deco = load_config("decoConfig.json", reslist)
    prop = load_config("propConfig.json", reslist)
    motions = load_config("furniMotionConfig.json", reslist)

    items = build_items(furni, deco, prop, motions, reslist)

    # 自定义条目（保留旧版经典名称）
    for custom in CUSTOM_ITEMS:
        custom_item = dict(custom)
        custom_item.update({
            "mask": 5,
            "coin": 0,
            "dollar": 0,
            "tradeable": True,
            "action": "",
            "animation": True,
            "motion": "custom",
            "kind": "furni",
            "w": 1,
            "h": 1,
            "dir": 1,
            "usage": None,
            "position": None,
            "alias": "",
            "custom": True,
            "image": make_svg_data_uri(custom["palette"], custom["rows"]),
        })
        items.append(custom_item)

    # 下载
    failures = []
    if not args.no_download:
        failures = download_all(items, args.workers, args.limit or None)

    # 如果没有缩略图，跳过（自定义条目除外）
    final = []
    missing_img = 0
    for item in items:
        if item["custom"]:
            final.append(item)
            continue
        path = thumb_path(item["code"])
        if path.exists() and path.stat().st_size > 32:
            final.append(item)
        else:
            missing_img += 1
    print(f"[items] 最终 {len(final)} 条；缺图 {missing_img} 条")

    meta = build_data_js(final, ROOT / "data.js")

    REPORT.write_text(json.dumps({
        "generated": meta["generated"],
        "total": meta["total"],
        "merged": meta["merged"],
        "missingImage": missing_img,
        "failures": failures[:200],
        "failureCount": len(failures),
    }, ensure_ascii=False, indent=2), encoding="utf-8")


if __name__ == "__main__":
    main()
