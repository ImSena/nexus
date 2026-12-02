const fs = require("fs");

const replicaSet = process.env.MONGO_REPLICA_SET;
const databaseName = process.env.MONGO_DATABASE;
const appUser = process.env.MONGO_APP_USER;
const appPassword = process.env.MONGO_APP_PASSWORD;

const memberHost = "mongo:27017";

const uri =
  "mongodb://mongo:27017/admin" +
  "?directConnection=true&serverSelectionTimeoutMS=2000";

let phase = "configuration";

try {
  if (!replicaSet || !databaseName || !appUser || !appPassword) {
    throw new Error("Missing MongoDB configuration.");
  }

  const rootPassword = fs
    .readFileSync("/run/nexus-mongo/current/root-password", "utf8")
    .trim();

  // Wait for MongoDB availability
  phase = "connection";

  let admin;
  let connected = false;

  for (let attempt = 0; attempt < 30; attempt++) {
    try {
      admin = connect(uri);
      admin.runCommand({ ping: 1 });

      connected = true;
      break;
    } catch {
      sleep(1000);
    }
  }

  if (!connected) {
    throw new Error("MongoDB connection timeout.");
  }

  print("MongoDB connection established.");

  // Authenticate root user
  phase = "root authentication";

  admin.auth("root", rootPassword);

  const rootStatus = admin.runCommand({
    connectionStatus: 1,
  });

  const rootAuthenticated = rootStatus.authInfo.authenticatedUsers.some(
    (user) => user.user === "root" && user.db === "admin",
  );

  if (!rootAuthenticated) {
    throw new Error("Root authentication failed.");
  }

  print("Root authenticated successfully.");

  // Initialize Replica Set
  phase = "replica set initialization";

  try {
    admin.runCommand({
      replSetGetConfig: 1,
    });

    print("Replica Set already initialized.");
  } catch (error) {
    if (error.code !== 94) {
      throw error;
    }

    admin.runCommand({
      replSetInitiate: {
        _id: replicaSet,
        members: [
          {
            _id: 0,
            host: memberHost,
          },
        ],
      },
    });

    print("Replica Set initialized.");
  }

  // Wait for PRIMARY election
  phase = "primary election";

  let primary = false;

  for (let attempt = 0; attempt < 30; attempt++) {
    const hello = admin.runCommand({ hello: 1 });

    if (hello.isWritablePrimary && hello.setName === replicaSet) {
      primary = true;
      break;
    }

    sleep(1000);
  }

  if (!primary) {
    throw new Error("Replica Set primary election timeout.");
  }

  print("Replica Set PRIMARY available.");

  // Validate Replica Set configuration
  phase = "replica set validation";

  const config = admin.runCommand({
    replSetGetConfig: 1,
  }).config;

  if (
    config._id !== replicaSet ||
    config.members.length !== 1 ||
    config.members[0].host !== memberHost
  ) {
    throw new Error("Unexpected Replica Set configuration.");
  }

  print("Replica Set configuration validated.");

  // Provision application user
  phase = "application user provisioning";

  const appDb = admin.getSiblingDB(databaseName);
  const existingUser = appDb.getUser(appUser);

  if (!existingUser) {
    appDb.createUser({
      user: appUser,
      pwd: appPassword,
      roles: [
        {
          role: "readWrite",
          db: databaseName,
        },
      ],
    });

    print("Application user created.");
  } else {
    const roles = existingUser.roles;

    if (
      roles.length !== 1 ||
      roles[0].role !== "readWrite" ||
      roles[0].db !== databaseName
    ) {
      throw new Error("Unexpected application user privileges.");
    }

    print("Application user already exists.");
  }

  // Verify application credentials
  phase = "application authentication";

  const verificationDb = connect(uri).getSiblingDB(databaseName);

  verificationDb.auth(appUser, appPassword);

  const appStatus = verificationDb.runCommand({
    connectionStatus: 1,
  });

  const authenticatedUsers = appStatus.authInfo.authenticatedUsers;

  const appAuthenticated =
    authenticatedUsers.length === 1 &&
    authenticatedUsers[0].user === appUser &&
    authenticatedUsers[0].db === databaseName;

  if (!appAuthenticated) {
    throw new Error("Application authentication failed.");
  }

  print("Application user authenticated successfully.");
  print("MongoDB initialization completed successfully.");

  quit(0);
} catch (error) {
  print(`ERROR during ${phase}: ${error.codeName ?? error.name}`);

  quit(1);
}
