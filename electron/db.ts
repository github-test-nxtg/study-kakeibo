import Database from 'better-sqlite3';
import schemaSql from '../docs/schema.sql';
import type { Transaction, TransactionInput } from '../src/types';
import { DEFAULT_CATEGORIES } from '../src/domain/categories';
import { createId } from '../src/utils/id';

/**
 * SQLite（better-sqlite3）での保存。メインプロセスだけで使う。
 * LocalStorageTransactionRepository と同じ振る舞いにする
 * （メモの前後の空白を削る、updatedAt を更新する、存在しない id の更新はエラー）。
 *
 * 入力値の検証は呼び出し側（electron/main.ts）で済ませてから呼ぶ。
 */
interface TransactionRow {
  id: string;
  type: Transaction['type'];
  date: string;
  category_id: string;
  amount: number;
  memo: string;
  created_at: string;
  updated_at: string;
}

export class DatabaseError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'DatabaseError';
  }
}

export class KakeiboDatabase {
  private readonly db: Database.Database;

  /** file に ':memory:' を渡すとメモリ上の DB になる（テスト用） */
  constructor(file: string, private readonly now: () => string = () => new Date().toISOString()) {
    this.db = new Database(file);
    this.db.pragma('journal_mode = WAL');
    this.db.pragma('foreign_keys = ON');
    this.db.exec(schemaSql);
    const seed = this.db.prepare(
      'INSERT OR IGNORE INTO categories (id, name, type, color, icon, sort_order) VALUES (?, ?, ?, ?, ?, ?)',
    );
    this.db.transaction(() => {
      DEFAULT_CATEGORIES.forEach((c, i) => seed.run(c.id, c.name, c.type, c.color, c.icon, i));
    })();
  }

  close() {
    this.db.close();
  }

  isInitialized(): boolean {
    return this.db.prepare("SELECT 1 FROM meta WHERE key = 'initialized'").get() !== undefined;
  }

  list(): Transaction[] {
    const rows = this.db.prepare('SELECT * FROM transactions ORDER BY rowid').all() as TransactionRow[];
    return rows.map(fromRow);
  }

  create(input: TransactionInput): Transaction {
    const now = this.now();
    const item: Transaction = { ...pickInput(input), memo: input.memo.trim(), id: createId(), createdAt: now, updatedAt: now };
    this.write(() => this.insert(item));
    return item;
  }

  update(id: string, input: TransactionInput): Transaction {
    return this.write(() => {
      const row = this.db.prepare('SELECT * FROM transactions WHERE id = ?').get(id) as TransactionRow | undefined;
      if (!row) throw new DatabaseError('対象のデータが見つかりません');
      const updated: Transaction = { ...fromRow(row), ...pickInput(input), memo: input.memo.trim(), updatedAt: this.now() };
      this.assertCategory(updated.categoryId);
      this.db
        .prepare('UPDATE transactions SET type = ?, date = ?, category_id = ?, amount = ?, memo = ?, updated_at = ? WHERE id = ?')
        .run(updated.type, updated.date, updated.categoryId, updated.amount, updated.memo, updated.updatedAt, id);
      return updated;
    });
  }

  remove(id: string): void {
    this.write(() => {
      this.db.prepare('DELETE FROM transactions WHERE id = ?').run(id);
    });
  }

  /** 削除の取り消し用。id・作成日時を保ったまま戻す（同じ id があれば置き換える） */
  restore(item: Transaction): void {
    this.write(() => {
      this.db.prepare('DELETE FROM transactions WHERE id = ?').run(item.id);
      this.insert(item);
    });
  }

  /** 全件置き換え（サンプルデータ投入・インポート）。途中で失敗したら何も変えない */
  replaceAll(items: Transaction[]): void {
    this.write(() => {
      this.db.prepare('DELETE FROM transactions').run();
      for (const item of items) this.insert(item);
    });
  }

  /** 書き込みはすべてトランザクションで行い、初期化済みの印も付ける */
  private write<T>(op: () => T): T {
    return this.db.transaction(() => {
      const result = op();
      this.db.prepare("INSERT OR IGNORE INTO meta (key, value) VALUES ('initialized', ?)").run(this.now());
      return result;
    })();
  }

  private insert(item: Transaction) {
    this.assertCategory(item.categoryId);
    this.db
      .prepare(
        'INSERT INTO transactions (id, type, date, category_id, amount, memo, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      )
      .run(item.id, item.type, item.date, item.categoryId, item.amount, item.memo, item.createdAt, item.updatedAt);
  }

  private assertCategory(categoryId: string) {
    if (!this.db.prepare('SELECT 1 FROM categories WHERE id = ?').get(categoryId)) {
      throw new DatabaseError(`カテゴリ「${categoryId}」はありません`);
    }
  }
}

function pickInput(input: TransactionInput): TransactionInput {
  return { type: input.type, date: input.date, categoryId: input.categoryId, amount: input.amount, memo: input.memo };
}

function fromRow(row: TransactionRow): Transaction {
  return {
    id: row.id,
    type: row.type,
    date: row.date,
    categoryId: row.category_id,
    amount: row.amount,
    memo: row.memo,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}
