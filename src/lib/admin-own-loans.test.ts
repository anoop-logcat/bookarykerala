import { describe, test } from 'node:test';
import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';

const admin = '00000000-0000-4000-8000-000000000001';
const librarian = '00000000-0000-4000-8000-000000000002';
const other = '00000000-0000-4000-8000-000000000003';
const book = '00000000-0000-4000-8000-000000000010';
const rental = '00000000-0000-4000-8000-000000000020';
const sql = (path: string) => readFileSync(path, 'utf8');
async function setup(user: string) {
  const db = new PGlite();
  await db.exec(`
    CREATE SCHEMA auth;
    CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
    CREATE TYPE public.app_role AS ENUM ('admin','librarian','reader');
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$ SELECT nullif(current_setting('test.user',true),'')::uuid $$;
    CREATE TABLE user_roles(user_id uuid, role app_role);
    INSERT INTO user_roles VALUES ('${admin}','admin'), ('${librarian}','librarian'), ('${other}','admin');
    CREATE FUNCTION public.has_role(_user_id uuid,_role app_role) RETURNS boolean LANGUAGE sql AS $$ SELECT EXISTS(SELECT 1 FROM user_roles WHERE user_id=_user_id AND role=_role) $$;
    CREATE FUNCTION public.is_staff_for_library(_library_id uuid) RETURNS boolean LANGUAGE sql AS $$ SELECT EXISTS(SELECT 1 FROM user_roles WHERE user_id=auth.uid() AND role IN ('admin','librarian')) $$;
    CREATE TABLE books(id uuid PRIMARY KEY,library_id uuid,availability text,updated_at timestamptz);
    CREATE TABLE rentals(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),user_id uuid,book_id uuid,tracking_status text,returned_at timestamptz,rented_at timestamptz DEFAULT now(),due_at timestamptz DEFAULT now()+interval '30 days',price_paid numeric DEFAULT 0,fine_amount numeric DEFAULT 0,return_requested_at timestamptz,delivery_address text,reminder_sent_at timestamptz,delivered_notified_at timestamptz,last_reminder_days int,reserved_until timestamptz);
    CREATE TABLE library_memberships(user_id uuid,library_id uuid,UNIQUE(user_id,library_id));
    INSERT INTO books VALUES ('${book}','${book}','available',now());
    INSERT INTO rentals(id,user_id,book_id,tracking_status) VALUES ('${rental}','${user}','${book}','requested');
  `);
  await db.exec(sql('drizzle/migrations/0011_prevent_staff_self_rentals.sql'));
  await db.exec(sql('drizzle/migrations/0013_reader_cancel_rental_request.sql'));
  await db.exec(sql('own-backend-admin-own-loans.sql'));
  await db.exec(sql('own-backend-librarian-own-loans.sql'));
  await db.query("SELECT set_config('test.user',$1,false)", [user]);
  return db;
}

describe('admin-only personal loan management', () => {
  test('admin can deliver and return their own requested loan', async () => {
    const db = await setup(admin);
    try {
      await db.query('SELECT librarian_mark_rented($1)', [rental]);
      assert.equal((await db.query<{tracking_status:string}>('SELECT tracking_status FROM rentals WHERE id=$1',[rental])).rows[0]?.tracking_status,'delivered');
      await db.query('SELECT librarian_mark_returned($1)', [rental]);
      assert.equal((await db.query<{tracking_status:string}>('SELECT tracking_status FROM rentals WHERE id=$1',[rental])).rows[0]?.tracking_status,'returned');
    } finally { await db.close(); }
  });
  test('admin can record a personal loan and correct its return date', async () => {
    const db = await setup(admin);
    try {
      const result = await db.query<{result:{rental_id:string}}>('SELECT librarian_log_rental($1,$2) AS result',[admin,book]);
      const id=result.rows[0]?.result.rental_id;
      assert.ok(id);
      await db.query('SELECT librarian_set_return($1,now())',[id]);
      assert.equal((await db.query<{tracking_status:string}>('SELECT tracking_status FROM rentals WHERE id=$1',[id])).rows[0]?.tracking_status,'returned');
    } finally { await db.close(); }
  });
  test('librarian can deliver, return and record their own loan', async () => {
    const db = await setup(librarian);
    try {
      await db.query('SELECT librarian_mark_rented($1)',[rental]);
      assert.equal((await db.query<{tracking_status:string}>('SELECT tracking_status FROM rentals WHERE id=$1',[rental])).rows[0]?.tracking_status,'delivered');
      await db.query('SELECT librarian_mark_returned($1)',[rental]);
      const r = await db.query<{result:{rental_id:string}}>('SELECT librarian_log_rental($1,$2) AS result',[librarian,book]);
      assert.ok(r.rows[0]?.result.rental_id);
    } finally { await db.close(); }
  });
  test('reader still cannot change their own loan status directly', async () => {
    const db = await setup('00000000-0000-4000-8000-000000000004');
    try {
      await assert.rejects(db.query("UPDATE rentals SET tracking_status='delivered' WHERE id=$1",[rental]));
    } finally { await db.close(); }
  });
  test('a different admin can handle another admins loan', async () => {
    const db = await setup(admin);
    try {
      await db.query("SELECT set_config('test.user',$1,false)",[other]);
      await db.query('SELECT librarian_mark_rented($1)',[rental]);
      assert.equal((await db.query<{tracking_status:string}>('SELECT tracking_status FROM rentals WHERE id=$1',[rental])).rows[0]?.tracking_status,'delivered');
    } finally { await db.close(); }
  });
  test('admin exception does not allow lending an already-delivered copy twice', async () => {
    const db = await setup(admin);
    try {
      await db.query("INSERT INTO rentals(user_id,book_id,tracking_status) VALUES($1,$2,'delivered')",[other,book]);
      await assert.rejects(db.query('SELECT librarian_mark_rented($1)',[rental]), /already lent/);
      await assert.rejects(db.query('SELECT librarian_log_rental($1,$2)',[admin,book]), /already lent/);
    } finally { await db.close(); }
  });
  test('owner cancellation still works for librarians', async () => {
    const db = await setup(librarian);
    try {
      await db.query('SELECT cancel_rental_request($1)',[rental]);
      assert.equal((await db.query<{tracking_status:string}>('SELECT tracking_status FROM rentals WHERE id=$1',[rental])).rows[0]?.tracking_status,'cancelled');
    } finally { await db.close(); }
  });
});
