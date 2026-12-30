import { loadMermaid } from "./mermaid-loader";

function designToken(name: string) {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}

export async function renderMermaidDiagrams(nodes: HTMLElement[], isCurrent: () => boolean) {
  if (!nodes.length || !isCurrent()) return;
  const mermaid = await loadMermaid();
  if (!isCurrent()) return;

  mermaid.initialize({
    startOnLoad: false,
    securityLevel: "strict",
    suppressErrorRendering: true,
    maxTextSize: 50_000,
    maxEdges: 500,
    theme: "base",
    themeVariables: {
      fontFamily: designToken("--mp-font-body"),
      primaryColor: designToken("--mp-selected"),
      primaryTextColor: designToken("--mp-selected-text"),
      primaryBorderColor: designToken("--mp-selected-border"),
      lineColor: designToken("--mp-muted"),
      secondaryColor: designToken("--mp-chrome"),
      tertiaryColor: designToken("--mp-paper"),
      background: designToken("--mp-paper"),
    },
    // Mermaid 13 uses SVG text by default. Keep the HTML labels plugin out.
    flowchart: { useMaxWidth: true },
  });

  for (const node of nodes) {
    if (!isCurrent() || !node.isConnected) return;
    node.setAttribute("aria-busy", "true");
    node.setAttribute("aria-label", "Mermaid diagram");
    const source = node.textContent ?? "";
    try {
      await mermaid.run({ nodes: [node] });
      if (!node.querySelector("svg")) throw new Error("Missing diagram");
    } catch {
      node.textContent = source;
      node.classList.add("mermaid-error");
      node.setAttribute("aria-label", "Mermaid diagram could not be rendered");
    } finally {
      node.removeAttribute("aria-busy");
    }
  }
}
