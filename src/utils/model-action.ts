/* 解析 Gemini 风格路径里的动作后缀，例如 :generateContent。 */

export type SupportedRouteAction = "generateContent" | "streamGenerateContent";

const SUPPORTED_ROUTE_ACTIONS: SupportedRouteAction[] = [
  "generateContent",
  "streamGenerateContent"
];

export function parseModelAction(
  value: string
): { alias: string; action: SupportedRouteAction } | null {
  for (const action of SUPPORTED_ROUTE_ACTIONS) {
    const suffix = `:${action}`;
    if (!value.endsWith(suffix)) {
      continue;
    }

    const alias = value.slice(0, value.length - suffix.length);
    if (!alias) {
      return null;
    }

    return { alias, action };
  }

  return null;
}
