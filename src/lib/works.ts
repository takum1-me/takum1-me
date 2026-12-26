import { getAllWorks, type Work } from "./microcms";

// 表示用のWork型に変換
export interface DisplayWork {
  title: string;
  subtitle?: string;
  url: string;
  githubUrl?: string;
  type: "personal" | "organization";
  genre?: "programming" | "design";
  photos?: {
    url: string;
    height: number;
    width: number;
  }[];
}

// 配列または文字列から最初の値を取得するヘルパー関数
function getFirstValue<T>(value: T | T[] | undefined): T | undefined {
  if (value === undefined) return undefined;
  if (Array.isArray(value)) return value[0];
  return value;
}

const mapToDisplayWork = (work: Work): DisplayWork | null => {
  // 配列から最初の値を取得
  const genre = getFirstValue(work.genre);
  const owner = getFirstValue(work.owner);

  // programmingの場合はlinkが必須、designの場合はphotosまたはlinkがあればOK
  if (genre === "programming" && !work.link) {
    return null;
  }

  if (genre === "design" && !work.photos && !work.link) {
    return null;
  }

  // genreが未設定の場合は、linkがあれば表示する
  if (!genre && !work.link) {
    return null;
  }

  // designでlinkがない場合は、photosの最初の画像のURLをダミーURLとして使用
  const url = work.link || (work.photos && work.photos.length > 0 ? "#" : "#");

  return {
    title: work.title,
    subtitle: work.outline,
    url: url,
    githubUrl: work.githuburl,
    type: owner || "personal",
    genre: genre,
    photos: work.photos,
  };
};

// microCMS外で管理する追加作品
const additionalWorks: DisplayWork[] = [
  {
    title: "Kraken Watcher",
    subtitle: "家庭の電気使用量と料金を見られるダッシュボード",
    url: "https://kraken-watcher.takum1.me/",
    type: "personal",
    genre: "programming",
  },
];

/** Works ページとトップで使う、つくったものの一覧 */
export async function getDisplayWorks(): Promise<DisplayWork[]> {
  const { contents } = await getAllWorks();
  return [
    ...contents
      .map(mapToDisplayWork)
      .filter((work): work is DisplayWork => work !== null),
    ...additionalWorks,
  ];
}
