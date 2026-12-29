import React, { useMemo, useState, useEffect, useCallback } from "react";
import type { Bean } from "../../../lib/microcms/beans-list";
import { toArray, beanPath } from "../../../lib/microcms/beans-list";
import type { FlavorColor } from "../../../lib/utils/flavor-color";
import {
  beanRoasts,
  mergeRoastNotes,
  type BeanRoast,
} from "../../../lib/utils/bean-roasts";
import { flavorField, type FlavorField } from "../../../lib/utils/flavor-field";
import { withoutCountry } from "../../../lib/utils/bean-name";
import { posterWordInk } from "../../../lib/utils/poster-word";
import {
  countryLabel,
  processLabel,
  genreLabel,
  varietyLabel,
} from "../../../data/bean-meta";
import { logNumber } from "../../../lib/utils/klog";
import type { BeanRoastLogLink } from "../../../lib/roast-logs";
import styles from "./BeansShowcase.module.css";

/** 焙煎ログの日付表示（日時までは要らないので日付だけ） */
function formatLogDate(iso: string | undefined): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleDateString("ja-JP", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    timeZone: "Asia/Tokyo",
  });
}

/** 味の名前を並べる。Astro 側の FlavorWords.astro と同じ組み方 */
function FlavorWords({
  notes,
  max,
}: {
  notes: FlavorColor[];
  /** 味の語の上限（質感の語は数えない） */
  max?: number;
}) {
  const words = [
    ...notes.filter((n) => n.kind === "flavor").slice(0, max),
    ...notes.filter((n) => n.kind === "texture"),
  ];
  if (words.length === 0) return null;
  return (
    <p className="flavor-words">
      {words.map((n, i) => (
        <span key={`${n.label}-${i}`}>{n.label}</span>
      ))}
    </p>
  );
}

/** 在庫の表示。焼いた豆はふつう在庫があるので、切れているときだけ出す */
const SOLD_OUT = "Sold out";

/** カード表示に必要な派生データをまとめた型 */
interface BeanView {
  bean: Bean;
  /** 焙煎度ごとの味。焙煎度を分けていない豆では 1 件 */
  roasts: BeanRoast[];
  countries: { label: string; flag: string }[];
  processes: string[];
  genres: string[];
  varieties: string[];
}

function toView(bean: Bean): BeanView {
  return {
    bean,
    roasts: beanRoasts(bean),
    countries: toArray(bean.country).map(countryLabel),
    processes: toArray(bean.process).map(processLabel),
    genres: toArray(bean.genre).map(genreLabel),
    varieties: toArray(bean.variety).map(varietyLabel),
  };
}

/** 焙煎度の表示名（入っているものだけ） */
const roastLabels = (view: BeanView) =>
  view.roasts.flatMap((r) => r.label ?? []);

/** 味のマス。焙煎度を分けた豆では、焙煎度の名前をそのまま見出しにする */
function FlavorBlocks({ roasts }: { roasts: BeanRoast[] }) {
  return roasts
    .filter((roast) => roast.notes.length > 0)
    .map((roast) => (
      <section key={roast.label ?? "flavor"} className={styles.block}>
        <h3 className={`${styles["block-title"]} grid-heading`}>
          {roasts.length > 1 ? roast.label : "Flavor"}
        </h3>
        <FlavorWords notes={roast.notes} />
      </section>
    ));
}

function BeanModal({
  view,
  logs,
  onClose,
}: {
  view: BeanView;
  logs: BeanRoastLogLink[];
  onClose: () => void;
}) {
  const { bean } = view;
  const roasts = roastLabels(view);
  const field = flavorField(flavorNotes(view));

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [onClose]);

  // 産地 → 品種 → 精製 → 焙煎度 → 種類
  const specs: { label: string; value: string }[] = [];
  if (view.countries.length)
    specs.push({
      label: "Origin",
      value: view.countries.map((c) => c.label).join(", "),
    });
  if (view.varieties.length)
    specs.push({ label: "Variety", value: view.varieties.join(", ") });
  if (view.processes.length)
    specs.push({ label: "Process", value: view.processes.join(", ") });
  if (roasts.length) specs.push({ label: "Roast", value: roasts.join(", ") });
  if (view.genres.length)
    specs.push({ label: "Type", value: view.genres.join(", ") });

  return (
    <div
      className={styles.overlay}
      onClick={(e) => e.target === e.currentTarget && onClose()}
      role="dialog"
      aria-modal="true"
      aria-label={bean.name}
    >
      <div className={styles.modal}>
        <button className={styles.close} onClick={onClose} aria-label="閉じる">
          Close ×
        </button>

        <div className={styles["modal-inner"]}>
          <div
            className={styles["modal-head"]}
            style={
              field
                ? ({ "--color-ink": field.ink } as React.CSSProperties)
                : undefined
            }
          >
            {field && (
              <div
                className={`${styles.fields} ${styles["fields--modal"]}`}
                aria-hidden="true"
              >
                <FlavorFields field={field} />
              </div>
            )}
            <h2 className={styles["modal-name"]}>{bean.name}</h2>
          </div>

          {bean.expalanation && (
            <p className={styles.explanation}>{bean.expalanation}</p>
          )}

          <FlavorBlocks roasts={view.roasts} />

          {specs.length > 0 && (
            <section className={styles.block}>
              <h3 className={`${styles["block-title"]} grid-heading`}>Spec</h3>
              <dl className={styles.specs}>
                {specs.map((s) => (
                  <div key={s.label} className={styles["spec-row"]}>
                    <dt className={styles["spec-label"]}>{s.label}</dt>
                    <dd className={styles["spec-value"]}>{s.value}</dd>
                  </div>
                ))}
              </dl>
            </section>
          )}

          {logs.length > 0 && (
            <section className={styles.block}>
              <h3 className={`${styles["block-title"]} grid-heading`}>
                Roast logs
              </h3>
              <ul className={styles["log-list"]}>
                {logs.map((log) => (
                  <li key={log.batchId}>
                    <a
                      className={styles["log-link"]}
                      href={`/beans/logs/${log.batchId}`}
                    >
                      <span>{formatLogDate(log.roastedAt)}</span>
                      <span>{logNumber(log.batchId)}</span>
                    </a>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {!bean.isAvailable && (
            <div className={styles["modal-foot"]}>
              <span className={styles["status-dot"]} />
              {SOLD_OUT}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/** 味の色の面。味の数だけ縦に分け、名前と同じ順に左から並べる */
function FlavorFields({ field }: { field: FlavorField }) {
  return field.colors.map((color, i) => (
    <span key={i} style={{ background: color }} />
  ));
}

/** カードに出す味。焙煎度をまとめて 3 つまで。残りは豆を開くと見られる */
const flavorNotes = (view: BeanView) =>
  mergeRoastNotes(view.roasts)
    .filter((n) => n.kind === "flavor")
    .slice(0, 3);

/** 帯の中の 1 件。国名は帯に大きく出ているので、名前からは外す */
function BeanRow({
  view,
  country,
  onOpen,
  onPoint,
}: {
  view: BeanView;
  country: string;
  onOpen: () => void;
  /** カーソルかフォーカスが乗った。y は帯の上端から行のまんなかまで */
  onPoint: (y: number) => void;
}) {
  const { bean } = view;
  const point = (row: HTMLElement) => {
    const band = row.closest("section");
    if (!band) return;
    const box = row.getBoundingClientRect();
    onPoint(box.top + box.height / 2 - band.getBoundingClientRect().top);
  };
  // リンクとして扱えるように <a>。通常クリックはモーダルを開き、
  // 修飾キー・中クリックはブラウザに任せて別タブで開けるようにする。
  const onClick = (e: React.MouseEvent<HTMLAnchorElement>) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0)
      return;
    e.preventDefault();
    onOpen();
  };

  return (
    <li>
      <a
        className={`${styles.bean} link-row`}
        href={beanPath(bean)}
        onClick={onClick}
        // 指で触る端末ではすぐ豆が開くので、色はそちらで見せる
        onPointerEnter={(e) =>
          e.pointerType !== "touch" && point(e.currentTarget)
        }
        onFocus={(e) =>
          e.currentTarget.matches(":focus-visible") && point(e.currentTarget)
        }
      >
        <h3 className={`${styles.name} link-title`}>
          <span className="sr-only">{country} </span>
          {withoutCountry(bean.name, country)}
        </h3>
        {!bean.isAvailable && <p>{SOLD_OUT}</p>}
        <FlavorWords notes={flavorNotes(view)} />
      </a>
    </li>
  );
}

/** 国の無い豆（ブレンドなど）をまとめる帯の名前 */
const NO_COUNTRY = "Blend";

/** 帯の地。フッターが墨なので、いちばん下の帯から上へ順に使う */
const TONES = [styles["band--mid"], "tone-ground", "", "tone-ground"];

/** 国ごとの帯。豆に乗ると、その行から上下へ味の色が開いて帯を満たす */
function CountryBand({
  label,
  views,
  tone,
  onOpen,
}: {
  label: string;
  views: BeanView[];
  tone: string | undefined;
  onOpen: (id: string) => void;
}) {
  const [pointed, setPointed] = useState<{ id: string; y: number } | null>(
    null,
  );
  const fields = useMemo(
    () => new Map(views.map((v) => [v.bean.id, flavorField(flavorNotes(v))])),
    [views],
  );
  const field = pointed ? fields.get(pointed.id) : null;

  return (
    <section
      className={`${styles.band} ${tone ?? ""}`}
      style={
        {
          "--page-word-left": posterWordInk(label).left,
          ...(pointed && { "--cell-open-y": `${Math.round(pointed.y)}px` }),
          // 面の上では、文字と国名をその面で読める色に替える
          ...(field && {
            "--color-ink": field.ink,
            "--color-letter": field.ink,
            color: field.ink,
          }),
        } as React.CSSProperties
      }
      onPointerLeave={() => setPointed(null)}
      onBlur={() => setPointed(null)}
    >
      {views.map(({ bean }) => {
        const own = fields.get(bean.id);
        return (
          own && (
            <div
              key={bean.id}
              className={styles.fields}
              data-open={(field && pointed?.id === bean.id) || undefined}
              aria-hidden="true"
            >
              <FlavorFields field={own} />
            </div>
          )
        );
      })}
      <h2 className="sr-only">{label}</h2>
      <p className={`${styles.word} poster-word`} aria-hidden="true">
        {label.toUpperCase()}
      </p>
      <ul className={styles.list}>
        {views.map((view) => (
          <BeanRow
            key={view.bean.id}
            view={view}
            country={label}
            onOpen={() => onOpen(view.bean.id)}
            onPoint={(y) => setPointed({ id: view.bean.id, y })}
          />
        ))}
      </ul>
    </section>
  );
}

/** /beans/<id> で直接開いたときの URL に戻す（一覧は /beans） */
const LIST_PATH = "/beans";

export default function BeansShowcase({
  beans,
  initialBeanId = null,
  roastLogs = {},
}: {
  beans: Bean[];
  /** /beans/<id> で来たとき、その豆のモーダルを開いた状態で始める */
  initialBeanId?: string | null;
  /** 豆 ID → その豆の焙煎ログ（新しい順）。モーダルからバッチへ辿らせる */
  roastLogs?: Record<string, BeanRoastLogLink[]>;
}) {
  /** 絞り込む国。null なら全部 */
  const [country, setCountry] = useState<string | null>(null);
  const [inStockOnly, setInStockOnly] = useState(false);
  const [openId, setOpenId] = useState<string | null>(initialBeanId);

  const views = useMemo(() => beans.map(toView), [beans]);

  // 戻る/進むで URL とモーダルの開閉を合わせる
  useEffect(() => {
    const sync = () => {
      const id = window.location.pathname
        .replace(/\/+$/, "")
        .slice(`${LIST_PATH}/`.length);
      setOpenId(
        window.location.pathname.startsWith(`${LIST_PATH}/`) ? id : null,
      );
    };
    window.addEventListener("popstate", sync);
    return () => window.removeEventListener("popstate", sync);
  }, []);

  /** モーダルを開く。URL も /beans/<id> にして、そのままリンクを送れるようにする */
  const open = useCallback((id: string) => {
    setOpenId(id);
    const path = `${LIST_PATH}/${id}`;
    if (window.location.pathname !== path)
      window.history.pushState({ beanId: id }, "", path);
  }, []);

  const countries = useMemo(
    () =>
      [
        ...new Set(views.flatMap((v) => v.countries.map((c) => c.label))),
      ].sort(),
    [views],
  );
  // 国名はどの国も同じ文字サイズ。いちばん長い国名の幅から決めておき、
  // 絞り込んでも大きさが変わらないようにする
  const longestWord = useMemo(
    () => Math.max(...countries.map((label) => posterWordInk(label).em), 3),
    [countries],
  );
  // 全部在庫ありの間は絞り込んでも変わらないので、在庫のボタンは出さない
  const hasSoldOut = views.some((v) => !v.bean.isAvailable);

  const filtered = useMemo(
    () =>
      views.filter(
        (v) =>
          (!country || v.countries.some((c) => c.label === country)) &&
          (!inStockOnly || v.bean.isAvailable),
      ),
    [views, country, inStockOnly],
  );

  /** 国ごとの帯。国の並びは絞り込みのボタンと同じ */
  const bands = useMemo(() => {
    const byCountry = new Map<string, BeanView[]>();
    for (const view of filtered) {
      const key = country ?? view.countries[0]?.label ?? NO_COUNTRY;
      byCountry.set(key, [...(byCountry.get(key) ?? []), view]);
    }
    return [...byCountry].sort(([a], [b]) => a.localeCompare(b));
  }, [filtered, country]);

  const openView = useMemo(
    () => views.find((v) => v.bean.id === openId) ?? null,
    [views, openId],
  );

  const close = useCallback(() => {
    setOpenId(null);
    if (window.location.pathname !== LIST_PATH)
      window.history.pushState({}, "", LIST_PATH);
  }, []);

  if (beans.length === 0) {
    return (
      <div className={styles.wrapper}>
        <p className={styles.empty}>まだ豆がありません。</p>
      </div>
    );
  }

  const hasFilters = countries.length > 1 || hasSoldOut;

  return (
    <div className={styles.wrapper}>
      <header className={styles.header}>
        <h1 className={styles.title}>
          Beans<span className="sr-only">（焙煎豆リスト）</span>
        </h1>
        {hasFilters && (
          <div
            className={styles.filters}
            role="group"
            aria-label="国で絞り込む"
          >
            <button
              className={styles.filter}
              aria-pressed={country === null}
              onClick={() => setCountry(null)}
              type="button"
            >
              All
            </button>
            {countries.map((label) => (
              <button
                key={label}
                className={styles.filter}
                aria-pressed={country === label}
                onClick={() => setCountry(country === label ? null : label)}
                type="button"
              >
                {label}
              </button>
            ))}
            {hasSoldOut && (
              <button
                className={styles.filter}
                aria-pressed={inStockOnly}
                onClick={() => setInStockOnly(!inStockOnly)}
                type="button"
              >
                In stock
              </button>
            )}
          </div>
        )}
        <nav className={styles.links} aria-label="関連ページ">
          <a className="link-row" href="/beans/logs">
            <span className="link-title">Roast logs</span>
          </a>
          <a className="link-row" href="/cupping">
            <span className="link-title">Cupping timer</span>
          </a>
        </nav>
      </header>

      {filtered.length === 0 ? (
        <p className={styles.empty}>条件に合う豆はありません。</p>
      ) : (
        <div
          className={styles.bands}
          style={{ "--page-word-em": longestWord } as React.CSSProperties}
        >
          {bands.map(([label, items], i) => (
            <CountryBand
              key={label}
              label={label}
              views={items}
              tone={TONES[(bands.length - 1 - i) % TONES.length]}
              onOpen={open}
            />
          ))}
        </div>
      )}

      {openView && (
        <BeanModal
          view={openView}
          logs={roastLogs[openView.bean.id] ?? []}
          onClose={close}
        />
      )}
    </div>
  );
}
