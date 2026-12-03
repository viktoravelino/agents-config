import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { ItemSelection } from "../catalog.ts";
import { copiesPlugin, mcpPlugin, type PluginCli } from "../cli-plugin.ts";
import type { Artifact, Context, Installer } from "./types.ts";

/** `~/.agents/skills` is read by Codex, Copilot and Bob alike, so all three install skills here. */
export const agentsSkills: Installer<"skills"> = (item, { home }) => ({
  kind: "symlink",
  path: join(home, ".agents", "skills", item.name),
  source: item.source,
});

/**
 * The plugin's `.mcp.json`, generated from `shared/mcp.json` with only the
 * selected servers. Claude, Codex and Copilot all read the plugin, so they
 * share this one file. Undefined when no server is selected.
 */
function mcpPluginFile(items: ItemSelection, { repo }: Context): Extract<Artifact, { kind: "file" }> | undefined {
  if (items.mcp.length === 0) return undefined;
  const source = join(repo, "shared", "mcp.json");
  const parsed: unknown = JSON.parse(readFileSync(source, "utf8"));
  const all = typeof parsed === "object" && parsed !== null && "mcpServers" in parsed ? parsed.mcpServers : undefined;
  const servers = typeof all === "object" && all !== null ? Object.entries(all).filter(([name]) => items.mcp.includes(name)) : [];
  return {
    kind: "file",
    path: join(repo, "shared", "plugins", "mcp", ".mcp.json"),
    source,
    content: JSON.stringify({ mcpServers: Object.fromEntries(servers) }, null, 2) + "\n",
    note: `servers: ${servers.map(([name]) => name).join(", ")}`,
  };
}

/** Claude reads the plugin from the checkout through its settings, so it only needs the generated file. */
export const mcpForClaude = (items: ItemSelection, ctx: Context): Artifact[] => {
  const file = mcpPluginFile(items, ctx);
  return file ? [file] : [];
};

/**
 * The generated file, then the repo's MCP plugin installed through the CLI's
 * own plugin commands. The file comes first so a copied plugin picks it up.
 */
export const mcpPluginFor =
  (cli: PluginCli) =>
  (items: ItemSelection, ctx: Context): Artifact[] => {
    const file = mcpPluginFile(items, ctx);
    if (!file) return [];
    const { id, marketplace, hash } = mcpPlugin(ctx.repo, file.content);
    return [
      file,
      {
        kind: "cli-plugin",
        path: `${cli} plugin ${id}`,
        note: copiesPlugin(cli) ? "reinstalled when it changes" : "read live from the checkout",
        cli,
        id,
        marketplace,
        repo: ctx.repo,
        hash,
      },
    ];
  };
