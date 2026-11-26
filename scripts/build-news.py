#!/usr/bin/env python3
"""Build news/data.json, the one file the News page (/news/ and /en/news/) renders from.

Sources (edit these, never the JSON):
  news/data/novedades.yaml     dated news items (Kubernetes, certifications, CNCF projects, own projects, others)
  news/data/labs.yaml          one entry per book with a public labs repository
  news/data/proximamente.yaml  books being written for certifications that do not exist yet

    python3 scripts/build-news.py                    # validate the YAML and write news/data.json
    python3 scripts/build-news.py --check            # exit 1 if news/data.json is stale or a source is invalid
    python3 scripts/build-news.py --src DIR --out F  # other source folder / output file (local previews)
    python3 scripts/build-news.py --import DIR       # copy research YAML (public fields only) into news/data/, then build

Every item is validated: required fields, ISO dates (YYYY-MM-DD), https links, both languages
present, and no em-dash or internal project names in public text. Items are written newest first.
Needs PyYAML (python3 -m pip install pyyaml).
"""
import json
import os
import re
import sys

try:
    import yaml
except ImportError:  # pragma: no cover
    sys.exit("build-news.py needs PyYAML: python3 -m pip install pyyaml")

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATE = re.compile(r"^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}:\d{2}(\.\d+)?Z)?$")
# The internal project name is spelled in two parts so this public file never contains it.
BANNED = [("\u2014", "em-dash"), ("h" + "eritage", "internal project name")]

SCHEMA = {
    "novedades": {
        "required": ["id", "category", "date", "title", "summary", "source_url", "source_name", "verified_on"],
        "bilingual": ["title", "summary"],
        "optional": ["label", "highlights"],
        "dates": ["date", "verified_on"],
        "urls": ["source_url"],
        "sort": lambda it: (str(it.get("date", "")), str(it.get("id", ""))),
    },
    "labs": {
        "required": ["book_id", "title", "series", "published_on_amazon", "labs_repo", "repo_updated_at", "lab_count", "is_new"],
        "bilingual": ["title"],
        "optional": ["amazon_url", "explorer_url"],
        "internal": ["evidence"],
        "dates": ["repo_updated_at"],
        "urls": ["labs_repo", "amazon_url", "explorer_url"],
        "sort": lambda it: (1 if it.get("is_new") else 0, str(it.get("repo_updated_at", ""))),
    },
    "proximamente": {
        "required": ["id", "certification", "status", "release_note", "source_url", "verified_on"],
        "bilingual": ["status", "release_note"],
        "optional": ["title", "source_name", "amazon_url"],
        "dates": ["verified_on"],
        "urls": ["source_url", "amazon_url"],
        "sort": None,
    },
}


def items_of(doc, name):
    """A source may be a bare list or a mapping that holds the list (items:, novedades:, labs:, ...)."""
    if doc is None:
        return []
    if isinstance(doc, list):
        return doc
    if isinstance(doc, dict):
        if isinstance(doc.get(name), dict):
            return items_of(doc[name], name)
        for k in ("items", name, "entries", "books", "news"):
            if isinstance(doc.get(k), list):
                return doc[k]
        lists = [v for v in doc.values() if isinstance(v, list)]
        if len(lists) == 1:
            return lists[0]
    raise ValueError("%s: expected a list of items" % name)


def norm(v):
    """YAML turns 2026-11-26 into a date object; the page wants the plain string."""
    if hasattr(v, "isoformat"):
        return v.isoformat()
    if isinstance(v, dict):
        return {k: norm(x) for k, x in v.items()}
    if isinstance(v, list):
        return [norm(x) for x in v]
    return v


def walk_text(v):
    if isinstance(v, str):
        yield v
    elif isinstance(v, dict):
        for x in v.values():
            yield from walk_text(x)
    elif isinstance(v, list):
        for x in v:
            yield from walk_text(x)


def validate(name, items):
    s, errs, seen = SCHEMA[name], [], set()
    for i, it in enumerate(items):
        where = "%s[%d] %s" % (name, i, it.get("id") or it.get("book_id") or "")
        if not isinstance(it, dict):
            errs.append(where + ": not a mapping")
            continue
        for k in s["required"]:
            if it.get(k) in (None, ""):
                errs.append("%s: missing %s" % (where, k))
        for k in s["bilingual"]:
            v = it.get(k)
            if not (isinstance(v, dict) and v.get("es") and v.get("en")):
                errs.append("%s: %s needs es and en" % (where, k))
        for k in s["dates"]:
            if it.get(k) and not DATE.match(str(it[k])):
                errs.append("%s: %s is not YYYY-MM-DD" % (where, k))
        for k in s["urls"]:
            v = it.get(k)
            vals = list(v.values()) if isinstance(v, dict) else [v] if v else []
            if any(not str(x).startswith("https://") for x in vals):
                errs.append("%s: %s must be an https link (or one per language)" % (where, k))
        key = it.get("id") or it.get("book_id")
        if key in seen:
            errs.append("%s: duplicate id" % where)
        seen.add(key)
        for t in walk_text(it):
            for ch, why in BANNED:
                if ch in t.lower():
                    errs.append("%s: %s in %r" % (where, why, t[:60]))
    return errs


def public(name, it, internal=False):
    """Only the schema fields reach data.json; research notes (note, ...) are dropped on import,
    and "internal" fields (labs evidence) stay in the YAML for reviewers but never reach the page."""
    s = SCHEMA[name]
    keep = s["required"] + s["optional"] + (s.get("internal", []) if internal else [])
    return {k: it[k] for k in keep if k in it and it[k] not in (None, "")}


def build(src):
    out, errs = {}, []
    for name in SCHEMA:
        path = os.path.join(src, name + ".yaml")
        doc = yaml.safe_load(open(path, encoding="utf-8")) if os.path.exists(path) else None
        items = [public(name, norm(x)) for x in items_of(doc, name)]
        errs += validate(name, items)
        if SCHEMA[name]["sort"]:
            items.sort(key=SCHEMA[name]["sort"], reverse=True)
        out[name] = items
    return out, errs


HEADERS = {}


def import_research(rdir, dst_dir):
    """Copy research YAML into news/data/, keeping only public fields and each file's header comment."""
    for name in SCHEMA:
        path = os.path.join(rdir, name + ".yaml")
        if not os.path.exists(path):
            continue
        items = [public(name, norm(x), internal=True) for x in items_of(yaml.safe_load(open(path, encoding="utf-8")), name)]
        out = os.path.join(dst_dir, name + ".yaml")
        head = ""
        if os.path.exists(out):
            head = "".join(l for l in open(out, encoding="utf-8") if l.startswith("#"))
        body = yaml.safe_dump(items, allow_unicode=True, sort_keys=False, width=10 ** 6)
        open(out, "w", encoding="utf-8").write(head + body)
        print("imported", len(items), name, "->", os.path.relpath(out, ROOT))


def main(argv):
    if "--import" in argv:
        import_research(argv[argv.index("--import") + 1], os.path.join(ROOT, "news", "data"))
    src = os.path.join(ROOT, "news", "data")
    dst = os.path.join(ROOT, "news", "data.json")
    if "--src" in argv:
        src = argv[argv.index("--src") + 1]
    if "--out" in argv:
        dst = argv[argv.index("--out") + 1]
    data, errs = build(src)
    if errs:
        print("invalid news data:\n  " + "\n  ".join(errs))
        sys.exit(1)
    text = json.dumps(data, ensure_ascii=False, indent=1) + "\n"
    cur = open(dst, encoding="utf-8").read() if os.path.exists(dst) else None
    if "--check" in argv:
        if cur != text:
            print("stale:", os.path.relpath(dst, ROOT))
            sys.exit(1)
        print("news data is up to date")
        return
    if cur != text:
        os.makedirs(os.path.dirname(dst), exist_ok=True)
        open(dst, "w", encoding="utf-8").write(text)
        print("wrote", dst, {k: len(v) for k, v in data.items()})
    else:
        print("nothing to do (already current)")


if __name__ == "__main__":
    main(sys.argv[1:])
