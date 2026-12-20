import { MongoClient, ServerApiVersion } from 'mongodb';

// Read-only runtime diagnostic. Never prints MONGODB_URI, credentials, hosts,
// certificate records, or other document contents.
const uri = process.env.MONGODB_URI;
const databaseName = process.env.MONGODB_DB || 'linuxterminal';

if (!uri) {
  console.error('MongoDB runtime check failed: MONGODB_URI is not configured.');
  process.exitCode = 1;
} else {
  const client = new MongoClient(uri, {
    serverSelectionTimeoutMS: 8000,
    maxPoolSize: 1,
    serverApi: { version: ServerApiVersion.v1, strict: true, deprecationErrors: true },
  });

  try {
    await client.connect();
    const db = client.db(databaseName);
    const collections = await db.listCollections({ name: 'certificates' }, { nameOnly: true }).toArray();
    const collectionExists = collections.length > 0;
    let ttlIndexPresent = false;

    if (collectionExists) {
      const indexes = await db.collection('certificates').listIndexes().toArray();
      ttlIndexPresent = indexes.some(index =>
        index.name === 'certificates_expiresAt_ttl' &&
        index.key?.expiresAt === 1 &&
        index.expireAfterSeconds === 0
      );
    }

    console.log(JSON.stringify({
      connected: true,
      database: databaseName,
      certificatesCollectionExists: collectionExists,
      certificatesExpiryTtlIndexPresent: ttlIndexPresent,
    }, null, 2));

    if (!collectionExists || !ttlIndexPresent) process.exitCode = 2;
  } catch {
    console.error('MongoDB runtime check failed: connection or read-only inspection failed. Details are intentionally suppressed to avoid leaking connection information.');
    process.exitCode = 1;
  } finally {
    await client.close().catch(() => {});
  }
}
