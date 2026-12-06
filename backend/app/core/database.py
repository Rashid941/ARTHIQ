from pymongo import MongoClient
from pymongo.errors import PyMongoError

from app.core.config import settings
from app.core.indexes import create_database_indexes


client = None
database = None


def connect_to_database():
    global client, database

    try:
        client = MongoClient(
            settings.MONGODB_URL,
            serverSelectionTimeoutMS=5000,
            connectTimeoutMS=10000,
            appname="ARTHIQ"
        )

        # Verify actual connectivity.
        client.admin.command("ping")

        database = client[settings.DATABASE_NAME]

        # Create indexes for the initial data architecture.
        create_database_indexes(database)

        print("ARTHIQ: MongoDB connected successfully.")

    except PyMongoError as error:
        if client:
            client.close()

        client = None
        database = None

        raise RuntimeError(
            f"ARTHIQ database initialization failed: {error}"
        ) from error


def close_database_connection():
    global client, database

    if client is not None:
        client.close()

    client = None
    database = None

    print("ARTHIQ: MongoDB connection closed.")


def get_database():
    if database is None:
        raise RuntimeError("Database is not connected.")

    return database