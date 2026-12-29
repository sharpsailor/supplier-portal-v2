import { Company, Part, User } from "./models";
import { hash_password } from "./password";

// Safe to run on every start: existing records are left as they are.
const insert_only = { upsert: true, returnDocument: "after" as const };

export async function seed(password: string) {
  const companies = [
    { name: "Acme Brakes", status: "approved", users: ["priya@acme.example.com", "ravi@acme.example.com"] },
    { name: "Bolt Co", status: "active", users: ["sales@bolt.example.com"] },
    { name: "Cedar Castings", status: "candidate", users: ["sales@cedar.example.com"] },
    { name: "Delta Plastics", status: "blocked", users: ["sales@delta.example.com"] },
  ];
  const password_hash = hash_password(password);

  async function add_user(email: string, role: string, company_id?: unknown) {
    const name = email.split("@")[0];
    await User.updateOne(
      { email },
      { $setOnInsert: { name, role, company_id, password_hash } },
      { upsert: true },
    );
  }

  await add_user("buyer@maker.example.com", "buyer");
  await add_user("manager@maker.example.com", "manager");

  for (const { name, status, users } of companies) {
    const company = await Company.findOneAndUpdate({ name }, { $setOnInsert: { status } }, insert_only);
    for (const email of users) await add_user(email, "supplier", company!._id);
  }

  await Part.updateOne(
    { part_number: "PART-001" },
    // the model file itself is chosen with the 3D viewer (C3)
    { $setOnInsert: { name: "Gearbox assembly", model_file: "part-001.glb" } },
    { upsert: true },
  );
}
