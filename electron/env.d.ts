/** esbuild の text ローダーで .sql をそのまま文字列として取り込む（build.mjs・npm test で設定） */
declare module '*.sql' {
  const sql: string;
  export default sql;
}
