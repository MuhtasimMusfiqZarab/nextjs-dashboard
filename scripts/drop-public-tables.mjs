import postgres from 'postgres';

const usage =
  'Usage: pnpm db:drop-tables -- --project-ref YOUR_SUPABASE_PROJECT_REF --confirm DROP_PUBLIC_TABLES';
const args = process.argv.slice(2);
const projectRefIndex = args.indexOf('--project-ref');
const confirmIndex = args.indexOf('--confirm');
const requestedProjectRef = projectRefIndex >= 0 ? args[projectRefIndex + 1] : '';
const confirmation = confirmIndex >= 0 ? args[confirmIndex + 1] : '';

if (
  !process.env.POSTGRES_URL ||
  !process.env.SUPABASE_PROJECT_REF ||
  !requestedProjectRef ||
  requestedProjectRef !== process.env.SUPABASE_PROJECT_REF ||
  confirmation !== 'DROP_PUBLIC_TABLES'
) {
  console.error(
    `Refusing to continue. A matching Supabase project reference and explicit confirmation are required.\n${usage}`,
  );
  process.exit(1);
}

const sql = postgres(process.env.POSTGRES_URL, {
  ssl: 'require',
  connect_timeout: 10,
});

try {
  const tables = await sql`
    SELECT c.relname AS table_name
    FROM pg_catalog.pg_class AS c
    JOIN pg_catalog.pg_namespace AS n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public'
      AND c.relkind IN ('r', 'p')
      AND NOT c.relispartition
    ORDER BY c.relname
  `;

  if (tables.length === 0) {
    console.log('No public data tables found. Nothing was dropped.');
  } else {
    console.log(
      `Dropping ${tables.length} public table(s) from Supabase project ${requestedProjectRef}:`,
    );
    for (const { table_name: tableName } of tables) {
      console.log(`- ${tableName}`);
    }
    console.warn(
      'CASCADE may also remove dependent views and foreign-key constraints.',
    );

    await sql.begin(async (transaction) => {
      for (const { table_name: tableName } of tables) {
        await transaction`
          DROP TABLE ${transaction('public')}.${transaction(tableName)} CASCADE
        `;
      }
    });

    console.log('All listed public tables were dropped successfully.');
  }
} catch (error) {
  console.error('Failed to drop public tables:', error);
  process.exitCode = 1;
} finally {
  await sql.end({ timeout: 5 });
}
