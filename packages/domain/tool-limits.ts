/**
 * How much of other agent tools' plans is used, as their services say. The
 * shapes of the answers were taken from Orca on 22 December 2026 (MIT, see
 * THIRD_PARTY_NOTICES.md).
 */
export interface ToolLimitWindow {
  label: string;
  /** From 0 to 100. */
  usedPercent: number;
  resetsAt: string | null;
}
export interface ToolLimitAnswer {
  plan: string | null;
  windows: ToolLimitWindow[];
  /** What is left on a prepaid account, such as "12.50 USD". */
  balance: string | null;
}
export interface AgentToolLimits extends ToolLimitAnswer {
  catalogId: string;
  name: string;
  /** Why there is nothing newer; earlier values stay beside it. */
  problem: string | null;
  /** When the values were read; null if they never were. */
  readAt: string | null;
}
/** The tools whose limits Topsl can read. */
export const toolsWithLimits: readonly string[] = [
  "antigravity",
  "copilot",
  "cursor",
  "dsh",
  "gemini",
  "grok",
  "kimi",
  "minimax-code",
  "mistral-vibe",
  "muse",
  "opencode",
  "zcode",
];

const number = (value: unknown): number | null => {
  const read =
    typeof value === "string" && value.trim() ? Number(value) : value;
  return typeof read === "number" && Number.isFinite(read) ? read : null;
};
const text = (value: unknown): string | null =>
  typeof value === "string" && value.trim() ? value.trim().slice(0, 80) : null;
/** A time in milliseconds, or as text, as ISO text. Services write "none" as 0 or the year 1. */
const time = (value: unknown): string | null => {
  const at =
    typeof value === "string" && !/^\d+$/.test(value)
      ? Date.parse(value)
      : (number(value) ?? NaN);
  return at > 0 && at < 8.64e15 ? new Date(at).toISOString() : null;
};
const window = (
  label: string,
  used: number | null,
  resets?: unknown,
): ToolLimitWindow[] =>
  used === null
    ? []
    : [
        {
          label,
          usedPercent: Math.round(Math.min(100, Math.max(0, used)) * 10) / 10,
          resetsAt: time(resets),
        },
      ];
/** Used of a limit, in percent. */
const share = (used: unknown, limit: unknown): number | null => {
  const [a, b] = [number(used), number(limit)];
  return a !== null && b !== null && b > 0 ? (a / b) * 100 : null;
};
const answer = (
  windows: ToolLimitWindow[],
  plan: unknown = null,
  balance: string | null = null,
): ToolLimitAnswer => ({ plan: text(plan), windows, balance });

export function copilotLimits(data: any): ToolLimitAnswer {
  const resets = data?.quota_reset_date_utc ?? data?.quota_reset_date;
  const one = (label: string, quota: any) => {
    if (!quota || typeof quota !== "object") return [];
    if (quota.unlimited === true)
      return window(label, quota.has_quota === false ? 100 : 0, resets);
    if (number(quota.entitlement) === 0) return [];
    const left = number(quota.percent_remaining);
    const taken =
      (number(quota.entitlement) ?? NaN) - (number(quota.remaining) ?? NaN);
    return window(
      label,
      left === null ? share(taken, quota.entitlement) : 100 - left,
      resets,
    );
  };
  const quotas = data?.quota_snapshots;
  return answer(
    [
      ...one("Premium requests, month", quotas?.premium_interactions),
      ...one("Chat, month", quotas?.chat),
      ...one("Completions, month", quotas?.completions),
    ],
    data?.copilot_plan?.replaceAll?.("_", " "),
  );
}

/** Seconds, milliseconds or text. */
const cursorTime = (value: unknown) => {
  const at = number(value);
  return at !== null && at < 1e12 ? at * 1000 : value;
};
const cursorPool = (pool: any, resets: unknown): ToolLimitWindow[] =>
  !pool || pool.enabled === false
    ? []
    : [
        ...window(
          "Billing period",
          number(pool.totalPercentUsed) ?? share(pool.used, pool.limit),
          resets,
        ),
        ...window("Cursor models", number(pool.autoPercentUsed), resets),
        ...window("Other models", number(pool.apiPercentUsed), resets),
      ];
/** `period` is the second answer, which newer plans need. */
export function cursorLimits(summary: any, period?: any): ToolLimitAnswer {
  const resets = cursorTime(summary?.billingCycleEnd),
    { plan, overall, onDemand } = summary?.individualUsage ?? {};
  const pool =
    plan?.enabled === false && overall?.enabled === true
      ? overall
      : (plan ?? overall);
  const newer = cursorPool(
    period?.planUsage,
    cursorTime(period?.billingCycleEnd),
  );
  return answer(
    [
      ...(newer.length
        ? newer
        : summary?.isUnlimited === true
          ? []
          : cursorPool(pool, resets)),
      ...(onDemand?.enabled === true
        ? window(
            "On demand",
            share(onDemand.used, onDemand.limit) ??
              number(onDemand.totalPercentUsed),
            resets,
          )
        : []),
    ],
    summary?.isUnlimited === true
      ? `${text(summary.membershipType) ?? ""} unlimited`
      : summary?.membershipType,
  );
}

export function grokLimits(data: any): ToolLimitAnswer {
  const config = data?.config ?? data,
    resets = config?.currentPeriod?.end ?? config?.billingPeriodEnd;
  return answer(
    [
      ...window("Week", number(config?.creditUsagePercent), resets),
      ...window(
        "Month",
        share(config?.used?.val, config?.monthlyLimit?.val),
        resets,
      ),
    ],
    config?.subscriptionTier
      ?.replace?.(/^SUBSCRIPTION_TIER_/i, "")
      .toLowerCase(),
  );
}
/** What `grok usage --json` prints. */
export const grokPrintedLimits = (data: any): ToolLimitAnswer =>
  answer(
    data?.status === "ok"
      ? window(
          /^monthly$/i.test(data.period) ? "Month" : "Week",
          number(data.usedPercent),
          data.resetsAt,
        )
      : [],
    data?.plan,
  );

/** What `agy usage` prints: one line of JSON among others. */
export function antigravityLimits(output: string): ToolLimitAnswer {
  for (const line of output.split("\n")) {
    if (!line.startsWith("{")) continue;
    let data: any;
    try {
      data = JSON.parse(line);
    } catch {
      continue;
    }
    if (data?.status !== "SUCCESS" || data.command?.name !== "usage") continue;
    const groups: any[] = data.command.data?.groups ?? [];
    return answer(
      groups.flatMap((group) => {
        const buckets = (group?.buckets ?? []).filter(
          (bucket: any) =>
            bucket?.disabled !== true &&
            number(bucket?.remaining_fraction) !== null,
        );
        return buckets.flatMap((bucket: any) =>
          window(
            [
              text(group.name),
              { "5h": "5 hours", weekly: "week" }[bucket.window as string] ??
                text(bucket.name),
            ]
              .filter(Boolean)
              .join(", "),
            (1 - number(bucket.remaining_fraction)!) * 100,
            bucket.reset_time,
          ),
        );
      }),
    );
  }
  return answer([]);
}

/** What `muse usage --json` prints. */
export const museLimits = (data: any): ToolLimitAnswer =>
  answer(
    [
      ...window(
        "5 hours",
        number(data?.allowance?.window?.usedPercent),
        data?.allowance?.window?.resetsAtMs,
      ),
      ...window(
        "Week",
        number(data?.allowance?.weekly?.usedPercent),
        data?.allowance?.weekly?.resetsAtMs,
      ),
    ],
    data?.allowance?.tier,
  );

export function zcodeLimits(data: any): ToolLimitAnswer {
  const minutes = (limit: any) =>
    limit.type === "TIME_LIMIT" && limit.unit === 5 && limit.number === 1
      ? 43_200
      : (number(limit.number) ?? 0) *
        ({ 1: 1440, 3: 60, 5: 1, 6: 10_080 }[limit.unit as number] ?? 0);
  const limits: any[] = Array.isArray(data?.data?.limits)
    ? data.data.limits.filter((limit: any) => limit)
    : [];
  const one = (label: string, limit: any) => {
    if (!limit) return [];
    const used =
      number(limit.currentValue) ??
      (number(limit.usage) ?? NaN) - (number(limit.remaining) ?? NaN);
    return window(
      label,
      share(used, limit.usage) ?? number(limit.percentage),
      limit.nextResetTime,
    );
  };
  const tokens = limits.filter((limit) =>
    ["TOKENS_LIMIT", "CREDIT_LIMIT"].includes(limit.type),
  );
  return answer(
    [
      ...one(
        "5 hours",
        tokens.find((limit) => minutes(limit) === 300),
      ),
      ...one(
        "Week",
        tokens.find((limit) => minutes(limit) === 10_080),
      ),
      ...one(
        "MCP tools, month",
        limits.find((limit) => limit.type === "TIME_LIMIT"),
      ),
    ],
    data?.data?.level,
  );
}

export function miniMaxLimits(data: any): ToolLimitAnswer {
  const models: any[] = data?.model_remains ?? [],
    item =
      models.find((each) => each?.model_name === "general") ??
      (models.length === 1 ? models[0] : null);
  const percent = (value: unknown) => {
    const read = number(
      typeof value === "string" ? value.replace("%", "") : value,
    );
    return read === null || read < 0 ? null : read;
  };
  const used = (span: string) => {
    const left = percent(item?.[`current_${span}_remaining_percent`]);
    return left === null
      ? share(
          percent(item?.[`current_${span}_used_percent`]),
          percent(item?.[`current_${span}_total_percent`]) || 100,
        )
      : 100 - left;
  };
  return answer([
    ...window("5 hours", used("interval"), item?.end_time),
    ...window("Week", used("weekly"), item?.weekly_end_time),
  ]);
}

export const mistralLimits = (data: any): ToolLimitAnswer =>
  answer(
    (number(data?.vibe_budget?.initial_budget) ?? 0) > 0
      ? window(
          "Month",
          number(data.vibe_budget.usage_percentage),
          data.vibe_budget.reset_at,
        )
      : [],
  );

export const openCodeGoLimits = (data: any): ToolLimitAnswer =>
  answer(
    (
      [
        ["5 hours", "rolling"],
        ["Week", "weekly"],
        ["Month", "monthly"],
      ] as const
    ).flatMap(([label, span]) =>
      window(
        label,
        number(data?.usage?.[span]?.percent),
        data?.usage?.[span]?.resetsAt,
      ),
    ),
    "Go",
  );

export function kimiLimits(data: any): ToolLimitAnswer {
  const one = (label: string, detail: any) =>
    window(
      label,
      share(
        number(detail?.used) ??
          (number(detail?.limit) ?? NaN) - (number(detail?.remaining) ?? NaN),
        detail?.limit,
      ),
      detail?.resetTime ?? detail?.resetAt,
    );
  const minutes = ({ window: span }: any) => {
    const unit = String(span?.timeUnit ?? "");
    return (
      (number(span?.duration) ?? 300) *
      (/HOUR/.test(unit)
        ? 60
        : /DAY/.test(unit)
          ? 1440
          : /SECOND/.test(unit)
            ? 1 / 60
            : 1)
    );
  };
  const [short] = (Array.isArray(data?.limits) ? [...data.limits] : [])
    .filter((limit) => limit)
    .sort((a, b) => Math.abs(minutes(a) - 300) - Math.abs(minutes(b) - 300));
  const month = data?.usages?.limit_month_total;
  return answer([
    ...one("5 hours", short?.detail),
    ...one("Week", data?.usage),
    ...window("Month", share(month?.used_ratio, 1), month?.reset_time),
  ]);
}

export function geminiLimits(data: any): ToolLimitAnswer {
  const buckets: any[] = Array.isArray(data) ? data : (data?.buckets ?? []);
  const merged = new Map<string, ToolLimitWindow>();
  for (const bucket of buckets) {
    const left = number(bucket?.remainingFraction);
    if (left === null) continue;
    const [one] = window(
      String(bucket.modelId ?? "")
        .replace(/^gemini-/, "")
        .replaceAll("-", " ") || "All models",
      (1 - left) * 100,
      bucket.resetTime,
    );
    // Models that share an allowance say the same.
    const key = `${one.usedPercent} ${one.resetsAt}`,
      known = merged.get(key);
    if (!known) merged.set(key, one);
    else known.label += `, ${one.label}`;
  }
  return answer([...merged.values()]);
}

export function deepSeekLimits(data: any): ToolLimitAnswer {
  const rows: any[] = data?.balance_infos ?? [];
  return answer(
    [],
    null,
    rows
      .filter(
        (row) =>
          number(row?.total_balance) !== null &&
          /^[A-Z]{3}$/i.test(row.currency),
      )
      .map(
        (row) =>
          `${number(row.total_balance)!.toFixed(2)} ${row.currency.toUpperCase()}`,
      )
      .join(", ") || null,
  );
}

/** The fullest window of each tool that is nearly used up and was read lately. */
export function fullestToolLimits(
  limits: readonly AgentToolLimits[],
  now: number,
  { from, within }: { from: number; within: number },
): Array<ToolLimitWindow & { catalogId: string; name: string }> {
  return limits.flatMap(({ catalogId, name, windows, readAt }) => {
    if (!readAt || now - Date.parse(readAt) > within) return [];
    const [fullest] = windows
      .filter(({ resetsAt }) => !resetsAt || Date.parse(resetsAt) > now)
      .sort((a, b) => b.usedPercent - a.usedPercent);
    return fullest && fullest.usedPercent >= from
      ? [{ ...fullest, catalogId, name }]
      : [];
  });
}
