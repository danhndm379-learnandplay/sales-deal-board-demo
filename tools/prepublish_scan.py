"""Checks to run before this repo is made public.

Illustrative data only. Every name and number in this demo is made up.

Run from the repo folder:
  python tools/prepublish_scan.py
  python tools/prepublish_scan.py --private-words "C:/somewhere/outside/the/repo/words.txt"
  python tools/prepublish_scan.py --history

What it checks (only files that git tracks, and optionally the whole history):
  1. no file that looks like a login, key or credential is tracked
  2. no text that looks like a key, token or password
  3. no email address other than example.com and GitHub no-reply addresses
  4. no long dash characters (the project writes a plain hyphen)
  5. no placeholder left in the text, marked with double square brackets that start with ADD
  6. the README says the data is made up and says that an AI assistant helped
  7. every image or file that a markdown file points to exists
  8. the private word list (--private-words): none of its words or phrases appear

The private word list is a plain text file, one word or phrase per line, that you or
another session keep OUTSIDE this repo, for example real company, region, product and
person names. This tool refuses a list that sits inside the repo, and it never prints
a word from the list: it prints only the file and line where one was found.

--history also searches every earlier commit, because anything ever committed becomes
public when the repo does.

Exit code 0 = every check passed. Uses only Python's built-in library.
"""

import argparse
import re
import subprocess
import sys
from pathlib import Path

REPO = Path(__file__).resolve().parent.parent
BAD_NAMES = re.compile(r"(^|/)(\.clasprc\.json|\.env($|\.)|.*credentials.*\.json|.*\.pem|.*\.key|id_rsa.*|\.clasp\.json)$", re.I)
KEY_LIKE = re.compile(
    r"((api[_-]?key|secret|passw(or)?d|token)\s*[:=]\s*[\"']?[A-Za-z0-9/+_.-]{8,}"
    r"|-----BEGIN [A-Z ]*PRIV" "ATE KEY-----"
    r"|AIza[0-9A-Za-z_-]{20}|ya29\.[0-9A-Za-z_-]{10}|ghp_[0-9A-Za-z]{20}|github_pat_[0-9A-Za-z_]{20}"
    r"|sk-[A-Za-z0-9]{20})", re.I)
EMAIL = re.compile(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}")
LONG_DASH = re.compile("[\u2013\u2014]")
PLACEHOLDER = re.compile(r"\[\[ADD:[^\]]*\]\]")
LINK = re.compile(r"!?\[[^\]]*\]\(([^)#\s]+)(?:#[^)]*)?\)")
TEXT_SUFFIXES = {".md", ".txt", ".js", ".json", ".py", ".csv", ".svg", ".html", ".yml", ".yaml", ".gitignore", ""}


def git(*args):
    return subprocess.run(["git", "-C", str(REPO), *args], capture_output=True, text=True, encoding="utf-8",
                          errors="replace", check=True).stdout


def tracked_files():
    return [f for f in git("ls-files").splitlines() if f]


def read_text(rel):
    path = REPO / rel
    if path.suffix.lower() not in TEXT_SUFFIXES or not path.is_file():
        return None
    try:
        return path.read_text(encoding="utf-8")
    except UnicodeDecodeError:
        return None


def lines_matching(pattern, texts):
    """[(file, line number)] where the pattern matches. Never returns the matched text."""
    hits = []
    for rel, text in texts.items():
        for number, line in enumerate(text.splitlines(), 1):
            if pattern.search(line):
                hits.append((rel, number))
    return hits


def history_texts():
    """Every added line of every commit, keyed by 'commit:file' so hits can be traced."""
    out = {}
    log = git("log", "--all", "-p", "--no-color", "--format=commit %h", "-U0")
    commit, file, lines = "", "", []
    for line in log.splitlines():
        if line.startswith("commit "):
            commit = line[7:]
        elif line.startswith("+++ b/"):
            if lines:
                out[f"{commit}:{file}"] = "\n".join(lines)
            file, lines = line[6:], []
        elif line.startswith("+") and not line.startswith("+++"):
            lines.append(line[1:])
    if lines:
        out[f"{commit}:{file}"] = "\n".join(lines)
    return out


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--private-words", help="a text file OUTSIDE the repo, one word or phrase per line")
    parser.add_argument("--history", action="store_true", help="also search every earlier commit")
    args = parser.parse_args()

    files = tracked_files()
    texts = {rel: t for rel in files for t in [read_text(rel)] if t is not None}
    results = []

    def record(title, hits, detail=""):
        results.append((title, hits))
        print(("PASS  " if not hits else "FAIL  ") + title)
        for hit in hits[:10]:
            print("      " + (f"{hit[0]} line {hit[1]}" if isinstance(hit, tuple) else str(hit)))
        if len(hits) > 10:
            print(f"      ... and {len(hits) - 10} more")
        if detail and hits:
            print("      " + detail)

    record("no login, key or credential file is tracked", [f for f in files if BAD_NAMES.search(f)])
    record("no text that looks like a key, token or password", lines_matching(KEY_LIKE, texts))

    emails = []
    for rel, text in texts.items():
        for number, line in enumerate(text.splitlines(), 1):
            for address in EMAIL.findall(line):
                if not re.search(r"@example\.(com|org)$|users\.noreply\.github\.com$|^noreply@", address, re.I):
                    emails.append((rel, number))
    record("no email address except example.com and GitHub no-reply", emails)
    record("no long dash characters", lines_matching(LONG_DASH, texts))
    record("no placeholder left to fill in, marked with double square brackets that start with ADD", lines_matching(PLACEHOLDER, texts))

    readme = texts.get("README.md", "")
    missing = []
    if "Illustrative data" not in readme:
        missing.append("README.md does not say 'Illustrative data'")
    if not re.search(r"\bAI\b|assistant", readme):
        missing.append("README.md has no statement that an AI assistant helped")
    record("the README says the data is made up and says an AI assistant helped", missing)

    broken = []
    for rel, text in texts.items():
        if not rel.lower().endswith(".md"):
            continue
        for target in LINK.findall(text):
            if re.match(r"[a-z]+:", target, re.I) or target.startswith("mailto:"):
                continue
            if not (REPO / Path(rel).parent / target).exists():
                broken.append(f"{rel}: {target}")
    record("every file a markdown link points to exists", broken)

    if args.private_words:
        words_file = Path(args.private_words).resolve()
        if REPO in words_file.parents:
            print("FAIL  the private word list must be OUTSIDE this repo, so it can never be committed")
            return 1
        words = [w.strip() for w in words_file.read_text(encoding="utf-8").splitlines() if w.strip()
                 and not w.startswith("#")]
        pattern = re.compile("|".join(re.escape(w) for w in words), re.I) if words else None
        hits = lines_matching(pattern, texts) if pattern else []
        record(f"none of the {len(words)} private words or phrases is in the tracked files", hits)
        if args.history and pattern:
            record("none of the private words was ever committed",
                   [(key, 0) for key, text in history_texts().items() if pattern.search(text)])
    else:
        print("SKIP  the private word list (give one with --private-words to scan for real names)")

    if args.history:
        old = history_texts()
        record("no key-like text anywhere in the history", [(k, 0) for k, t in old.items() if not k.endswith(":tools/prepublish_scan.py") and KEY_LIKE.search(t)])
        record("no login or credential file anywhere in the history",
               [(f"{k.split(':', 1)[0]}", 0) for k in old if BAD_NAMES.search(k.split(":", 1)[1])])

    failed = sum(1 for _, hits in results if hits)
    print(f"\n{len(results) - failed} of {len(results)} checks passed")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
