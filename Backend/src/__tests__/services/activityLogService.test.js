const { logActivity } = require("../../services/activityLogService");

describe("logActivity", () => {
  const actor = { id: 7, name: "Gerges" };
  let db;

  beforeEach(() => {
    db = {
      activityLog: {
        create: jest.fn().mockResolvedValue({ id: 1 }),
      },
    };
  });

  const savedData = () => db.activityLog.create.mock.calls[0][0].data;

  it("creates one activity-log row with the mapped fields", async () => {
    await logActivity(
      db,
      actor,
      "SUBMIT_AUDIT",
      "audit",
      "Aud-27-12-26-001-Project",
      "Audit submitted",
    );

    expect(db.activityLog.create).toHaveBeenCalledTimes(1);
    expect(db.activityLog.create).toHaveBeenCalledWith({
      data: {
        user_id: 7,
        username: "Gerges",
        action: "SUBMIT_AUDIT",
        entity_type: "audit",
        entity_ref: "Aud-27-12-26-001-Project",
        details: "Audit submitted",
      },
    });
  });

  it("returns the record created by Prisma", async () => {
    await expect(
      logActivity(db, actor, "CREATE", "user", 11, "User created"),
    ).resolves.toEqual({ id: 1 });
  });

  it.each([
    ["number", 42, "42"],
    ["zero", 0, "0"],
    ["string", "AUD-001", "AUD-001"],
    ["null", null, null],
    ["undefined", undefined, null],
  ])("converts an entity reference supplied as %s", async (_label, value, expected) => {
    await logActivity(db, actor, "ACTION", "audit", value, "details");

    expect(savedData().entity_ref).toBe(expected);
  });

  it.each([
    ["null", null],
    ["undefined", undefined],
    ["empty string", ""],
  ])("stores null details when details are %s", async (_label, details) => {
    await logActivity(db, actor, "ACTION", "audit", 1, details);

    expect(savedData().details).toBeNull();
  });

  it("stores null entity reference and details when omitted", async () => {
    await logActivity(db, actor, "LOGIN", "user");

    expect(savedData()).toMatchObject({
      entity_ref: null,
      details: null,
    });
  });

  it("propagates database errors", async () => {
    db.activityLog.create.mockRejectedValue(new Error("Database unavailable"));

    await expect(
      logActivity(db, actor, "ACTION", "audit", 1, "details"),
    ).rejects.toThrow("Database unavailable");
  });

  it.each([null, undefined])("rejects a missing actor (%p)", async (missingActor) => {
    await expect(
      logActivity(db, missingActor, "ACTION", "audit"),
    ).rejects.toThrow(TypeError);

    expect(db.activityLog.create).not.toHaveBeenCalled();
  });
});