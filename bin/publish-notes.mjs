import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { createHash } from "node:crypto";

const root = fileURLToPath(new URL("../", import.meta.url));
process.chdir(root);
const args = process.argv.slice(2);
if (
  args.some(
    (a) =>
      !["--publish", "--allow-empty", "--check", "--list"].includes(a) &&
      !/^--(add|remove)=.+/.test(a),
  )
)
  throw Error("Unknown option");
const source = path.resolve(process.env.NOTES_SOURCE || "D:/notes/Blog");
const quartz = path.resolve(".quartz-local");
const rev = "260c208ebbb402fa1a70fb4122f9cc87ed943498";
const run = (cmd, argv, cwd = root) =>
  execFileSync(cmd, argv, { cwd, stdio: "inherit" });
const git = (...argv) => execFileSync("git", argv, { encoding: "utf8" }).trim();
const read = (f) => fs.readFileSync(f, "utf8");
const hash = (f) =>
  createHash("sha256").update(fs.readFileSync(f)).digest("hex");
const posix = (f) => f.split(path.sep).join("/");
const manifest = "_quartz/generated.json";
const previous = fs.existsSync(manifest) ? JSON.parse(read(manifest)) : {};
const fail = (msg) => {
  throw Error(msg);
};
if (!fs.statSync(source).isDirectory() || fs.lstatSync(source).isSymbolicLink())
  fail("Invalid Blog folder");
if (!fs.existsSync(quartz)) {
  run("git", ["init", "-q", quartz]);
  run(
    "git",
    ["fetch", "--depth=1", "https://github.com/jackyzha0/quartz.git", rev],
    quartz,
  );
  run("git", ["checkout", "--detach", rev], quartz);
}
if (git("-C", quartz, "rev-parse", "HEAD") !== rev)
  fail("Unexpected Quartz version");
if (!fs.existsSync(path.join(quartz, "node_modules/yaml/package.json"))) {
  if (process.platform === "win32")
    run("cmd.exe", ["/d", "/c", "npm ci --no-audit --no-fund"], quartz);
  else run("npm", ["ci", "--no-audit", "--no-fund"], quartz);
}
const yaml = createRequire(path.join(quartz, "package.json"))("yaml");
fs.copyFileSync(
  "_quartz/quartz.config.yaml",
  path.join(quartz, "quartz.config.yaml"),
);
const walk = (dir) =>
  fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    if (e.name.startsWith(".")) return [];
    const file = path.join(dir, e.name);
    if (e.isSymbolicLink()) fail("Links not allowed: " + file);
    return e.isDirectory() ? walk(file) : [file];
  });
const notes = new Map();
const files = walk(source);
// Only explicitly chosen paths outside Blog are read. Never enumerate the vault.
const selection = path.join(quartz, "selected-notes.json");
const chosen = new Map(
  process.env.NOTES_SOURCE || !fs.existsSync(selection)
    ? []
    : JSON.parse(read(selection)),
);
const today = new Date().toLocaleDateString("sv-SE");
for (const arg of args) {
  const pick = arg.match(/^--(add|remove)=(.+)$/);
  if (!pick) continue;
  if (process.env.NOTES_SOURCE)
    fail("Clear NOTES_SOURCE before selecting files");
  const file = path.resolve(pick[2]);
  const existing = [...chosen.keys()].find(
    (f) => path.relative(f, file) === "",
  );
  if (pick[1] === "remove") {
    if (!existing) fail("Not in the local selection: " + file);
    chosen.delete(existing);
    continue;
  }
  if (!/\.md$/i.test(file)) fail("Select Markdown only");
  if (files.some((f) => path.relative(f, file) === ""))
    fail("For files inside Blog use publish: true");
  if (!existing) chosen.set(file, today);
}
if (args.includes("--list")) {
  console.log("Extra files selected outside Blog:", [...chosen.keys()]);
  process.exit(0);
}
for (const file of [
  ...files.filter((f) => /\.md$/i.test(f)),
  ...chosen.keys(),
]) {
  const manual = chosen.has(file);
  if (manual && (!fs.existsSync(file) || !fs.lstatSync(file).isFile()))
    fail("Missing selection; use -RemoveNote: " + file);
  const raw = read(file).replace(/^\uFEFF/, "");
  const match = raw.match(
    /^---\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)([\s\S]*)$/,
  );
  if (!match && !manual) continue;
  if (!match && /^---\s*$/m.test(raw.split("\n")[0]))
    fail("Check frontmatter: " + file);
  const fm = match ? (yaml.parse(match[1], { maxAliasCount: 0 }) ?? {}) : {};
  if (typeof fm !== "object" || Array.isArray(fm))
    fail("Invalid metadata: " + file);
  if (
    (fm.publish !== true && (!manual || Object.hasOwn(fm, "publish"))) ||
    fm.draft
  ) {
    if (manual) console.log("Excluded by publish/draft:", file);
    continue;
  }
  if (fm.password || fm.private || fm.encrypted || fm.unlisted)
    fail("Conflicting privacy flags: " + file);
  const name = path.parse(file).name;
  if (/[\[\]#|]/.test(name)) fail("Use a simple filename: " + name);
  if (/^(index|404|tags|static)$/i.test(name) || notes.has(name.toLowerCase()))
    fail("Reserved or duplicate filename: " + file);
  let body = match ? match[2] : raw;
  const heading = body.match(/^\s*#\s+([^\r\n]+)\r?\n/);
  const title = fm.title || heading?.[1].trim() || name;
  if (heading && heading[1].trim() === title)
    body = body.slice(heading[0].length);
  const { description = "", date = chosen.get(file), tags = [] } = fm;
  if (
    !/^\d{4}-\d\d-\d\d$/.test(date) ||
    new Date(date).toISOString().slice(0, 10) !== date
  )
    fail("Set date: YYYY-MM-DD in " + file);
  if (
    !Array.isArray(tags) ||
    tags.some((t) => typeof t !== "string" || !/^[\p{L}\p{N}_-]+$/u.test(t))
  )
    fail("Use simple tag names in " + file);
  for (const v of [title, description])
    if (typeof v !== "string" || /[<>\r\n]|\{[%{]/.test(v))
      fail("Use plain text metadata: " + file);
  notes.set(name.toLowerCase(), {
    name,
    assetRoot: manual ? path.dirname(file) : source,
    meta: { title, description, date, tags, publish: true },
    body,
  });
}
if (!notes.size && !args.includes("--allow-empty"))
  fail("No selected notes. To withdraw the last note pass --allow-empty.");
const work = fs.mkdtempSync(path.join(quartz, "stage-"));
const input = path.join(work, "input"),
  output = path.join(work, "output");
fs.mkdirSync(input);
const md = (meta, body) => "---\n" + yaml.stringify(meta) + "---\n\n" + body;
const selected = [...notes.values()].sort((a, b) =>
  b.meta.date.localeCompare(a.meta.date),
);
const assets = new Map();
for (const { name, meta, body, assetRoot } of selected) {
  const prose = body
    .replace(/^```[^\n]*\n[\s\S]*?^```[ \t]*$/gm, "")
    .replace(/`[^`\n]*`/g, "");
  const refs = [
    ...prose.matchAll(/\[\[([^\]|#]+)(?:[^\]]*)\]\]|\]\(([^)]+)\)/g),
  ];
  for (const m of refs) {
    let target = decodeURIComponent(
      (m[1] || m[2]).split("#")[0].trim().replace(/^<|>$/g, ""),
    );
    if (!target || /^(https?:|mailto:|tel:)/i.test(target)) continue;
    if (notes.has(target.replace(/\.md$/i, "").toLowerCase())) continue;
    // Obsidian can embed a bare filename from assets/<note name>/.
    const bare = m[1] && !/[\\/:]/.test(target);
    if (bare) target = "assets/" + target;
    const folder = path.join(assetRoot, "assets");
    const nested = path.join(folder, name, path.basename(target));
    const src = bare && fs.existsSync(nested) ? nested : path.join(assetRoot, target);
    if (
      !/^assets\/[^./\\:][^/\\:]*\.(png|jpe?g|webp|gif|pdf|avif)$/i.test(
        target,
      ) ||
      !fs.existsSync(src) ||
      fs.lstatSync(folder).isSymbolicLink() ||
      !fs.lstatSync(src).isFile() ||
      fs.lstatSync(path.dirname(src)).isSymbolicLink()
    )
      fail(name + ": unknown or unpublished link: " + target);
    const key = target.toLowerCase();
    if (assets.has(key) && assets.get(key).src !== src)
      fail("Duplicate attachment: " + target);
    assets.set(key, { src, target });
  }
  fs.writeFileSync(path.join(input, name + ".md"), md(meta, body));
  console.log("Selected:", meta.date, name);
}
for (const { src, target: a } of assets.values()) {
  console.log("Attachment:", a);
  fs.mkdirSync(path.join(input, "assets"), { recursive: true });
  fs.copyFileSync(src, path.join(input, a));
}
const index = selected
  .map((n) => "- " + n.meta.date + " · [[" + n.name + "|" + n.meta.title + "]]")
  .join("\n");
fs.writeFileSync(
  path.join(input, "index.md"),
  md(
    {
      title: "Notes",
      publish: true,
      date: selected[0]?.meta.date || "2026-12-30",
    },
    "[← Blog](https://scye5.github.io/blog/)\n\n" + index + "\n",
  ),
);
run(
  process.execPath,
  [
    "quartz/bootstrap-cli.mjs",
    "build",
    "-d",
    posix(path.relative(quartz, input)),
    "-o",
    posix(path.relative(quartz, output)),
  ],
  quartz,
);
const pages = Object.values(
  JSON.parse(read(path.join(output, "static/contentIndex.json"))),
);
const next = new Map();
for (const f of walk(output))
  next.set("notes/" + posix(path.relative(output, f)), f);
for (const { name, meta, body } of selected) {
  const page = pages.find((p) => p.filePath === name + ".md");
  if (
    !page ||
    !next.has("notes/" + page.slug + ".html") ||
    !/^[\p{L}\p{N}_.-]+$/u.test(page.slug)
  )
    fail("Check Quartz slug: " + name);
  const slug = page.slug;
  const stub = path.join(work, slug + ".md");
  const { title, date, description, tags } = meta;
  fs.writeFileSync(
    stub,
    md(
      {
        layout: "post",
        title,
        date,
        description,
        tags,
        redirect: "/notes/" + slug + ".html",
        read_minutes: Math.max(
          1,
          Math.ceil(body.trim().split(/\s+/).length / 200),
        ),
      },
      "",
    ),
  );
  next.set("_posts/quartz/" + date + "-" + slug + ".md", stub);
}
if (next.size !== walk(output).length + notes.size)
  fail("Duplicate output name");
const generated = Object.fromEntries(
  [...next].map(([dest, f]) => [dest, hash(f)]),
);
const paths = new Set([...Object.keys(previous), ...next.keys()]);
for (const dest of paths) {
  if (
    !/^(notes|_posts\/quartz)\//.test(dest) ||
    /[\\:]/.test(dest) ||
    dest.split("/").some((s) => !s || s.startsWith("."))
  )
    fail("Invalid path " + dest);
  for (let p = dest; p !== "."; p = path.dirname(p))
    if (fs.existsSync(p) && fs.lstatSync(p).isSymbolicLink())
      fail("Unexpected link " + p);
  if (fs.existsSync(dest) && !Object.hasOwn(previous, dest))
    fail("Refusing to overwrite " + dest);
  if (
    fs.existsSync(dest) &&
    hash(dest) !== previous[dest] &&
    hash(dest) !== generated[dest]
  )
    fail("Modified generated file: " + dest);
}
for (const [dest, f] of next) {
  if (fs.existsSync(dest) && hash(dest) === generated[dest]) continue;
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.copyFileSync(f, dest);
}
for (const dest of Object.keys(previous))
  if (!next.has(dest) && fs.existsSync(dest)) {
    console.log("Withdraw:", dest);
    fs.unlinkSync(dest);
  }
fs.writeFileSync(manifest, JSON.stringify(generated, null, 2) + "\n");
if (args.some((a) => /^--(add|remove)=/.test(a)))
  fs.writeFileSync(selection, JSON.stringify([...chosen], null, 2) + "\n");
if (path.dirname(work) === quartz && path.basename(work).startsWith("stage-"))
  fs.rmSync(work, { recursive: true });
console.log(
  "Blog: http://localhost:8080/blog/   Notes: http://localhost:8080/notes/",
);

if (args.includes("--publish") || args.includes("--check")) {
  if (
    git("branch", "--show-current") !== "main" ||
    !/^https:\/\/github\.com\/scye5\/scye5\.github\.io(\.git)?\/?$/i.test(
      git("remote", "get-url", "--push", "origin"),
    )
  )
    fail("Check branch and origin");
  if (git("diff", "--cached", "--name-only"))
    fail("Commit or unstage existing staged changes first");
  const first = !git("ls-tree", "--name-only", "HEAD", "--", manifest);
  const tracked = first ? {} : JSON.parse(git("show", "HEAD:" + manifest));
  const scope = new Set([...Object.keys(tracked), ...next.keys(), manifest]);
  if (first) {
    const setup = [
      "_config.yml",
      "_pages/blog.md",
      ".gitignore",
      ".gitattributes",
      "_plugins/quartz_static.rb",
      "_quartz/quartz.config.yaml",
      "_quartz/README.md",
      "bin/publish-notes.mjs",
      "bin/publish-notes.ps1",
    ];
    const baseline = path.join(quartz, "setup-hashes.json");
    if (fs.existsSync(baseline)) {
      const hashes = JSON.parse(read(baseline));
      for (const f of setup)
        if (hashes[f] !== hash(f))
          fail(
            "Review and commit setup edits before initial publication: " + f,
          );
    }
    for (const f of setup) scope.add(f);
  }
  const stage = (dry) =>
    execFileSync(
      "git",
      [
        "--literal-pathspecs",
        "add",
        ...(dry ? ["--dry-run"] : []),
        "-A",
        "--pathspec-from-file=-",
        "--pathspec-file-nul",
      ],
      { input: [...scope].join("\0") + "\0", encoding: "utf8" },
    );
  const changes = stage(true).trim();
  if (!changes) console.log("Already up to date.");
  else if (args.includes("--check"))
    console.log("Dry run only. Paths changed:", changes.split("\n").length);
  else {
    run("git", ["fetch", "origin", "main"]);
    if (git("rev-parse", "HEAD") !== git("rev-parse", "origin/main"))
      fail("Sync main first; refusing to push other commits");
    stage(false);
    run("git", ["commit", "-m", "Publish selected Obsidian notes"]);
    run("git", ["push", "origin", "HEAD:main"]);
  }
}
