const { logActivity } = require("../../services/activityLogService");

describe("logActivity", () => {
  const actor = { id: 99, name: "Admin" };
  let db;

  beforeEach(() => {
    db = { activityLog: { create: jest.fn().mockResolvedValue(undefined) } };
  });

  const loggedData = () => db.activityLog.create.mock.calls[0][0].data;

  it("writes one row describing who did what to which entity", async () => {
    await logActivity(db, actor, "Create user", "user", 5, "Gerges <gerges@example.com>");

    expect(db.activityLog.create).toHaveBeenCalledTimes(1);
    expect(loggedData()).toEqual({
      userId: 99,
      userName: "Admin",
      action: "Create user",
      entityType: "user",
      entityRef: "5",
      details: "Gerges <gerges@example.com>",
    });
  });

  it.each([null, undefined])("stores a null entityRef when it is %p", async (entityRef) => {
    await logActivity(db, actor, "Action", "user", entityRef, "details");

    expect(loggedData().entityRef).toBeNull();
  });

  it("keeps an entityRef of 0 instead of treating it as missing", async () => {
    await logActivity(db, actor, "Action", "user", 0, "details");

    expect(loggedData().entityRef).toBe("0");
  });

  it.each([undefined, ""])("stores null details when they are %p", async (details) => {
    await logActivity(db, actor, "Action", "user", 1, details);

    expect(loggedData().details).toBeNull();
  });
});
