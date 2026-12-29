import { Banner } from "@astryxdesign/core/Banner";
import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { Center } from "@astryxdesign/core/Center";
import { Heading } from "@astryxdesign/core/Heading";
import { SegmentedControl, SegmentedControlItem } from "@astryxdesign/core/SegmentedControl";
import { Text } from "@astryxdesign/core/Text";
import { TextInput } from "@astryxdesign/core/TextInput";
import { VStack } from "@astryxdesign/core/VStack";
import { useState, type FormEvent } from "react";
import { sign_in, type Role, type User } from "./api";

const roles: { role: Role; label: string; demo: string }[] = [
  { role: "buyer", label: "Buyer", demo: "buyer@maker.example.com" },
  { role: "manager", label: "Manager", demo: "manager@maker.example.com" },
  { role: "supplier", label: "Supplier", demo: "priya@acme.example.com" },
];

export function Login({ on_sign_in }: { on_sign_in: (user: User) => void }) {
  const [role, set_role] = useState<Role>("buyer");
  const [email, set_email] = useState("");
  const [password, set_password] = useState("");
  const [error, set_error] = useState("");
  const [busy, set_busy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    set_busy(true);
    set_error("");
    try {
      on_sign_in(await sign_in(email, password, role));
    } catch (e) {
      set_error((e as Error).message);
      set_busy(false);
    }
  }

  return (
    <Center minHeight="100dvh" padding={4}>
      <Card width="100%" maxWidth={400} padding={6} elevation="low">
        <form onSubmit={submit}>
          <VStack gap={4}>
            <VStack gap={1}>
              <Heading level={1}>Supplier Portal</Heading>
              <Text color="secondary">Sign in to continue</Text>
            </VStack>
            <VStack gap={1}>
              <Text type="label">I am a</Text>
              <SegmentedControl label="User type" layout="fill" value={role} onChange={(value) => set_role(value as Role)}>
                {roles.map((r) => (
                  <SegmentedControlItem key={r.role} value={r.role} label={r.label} />
                ))}
              </SegmentedControl>
            </VStack>
            <TextInput label="Email" type="email" autoComplete="username" isRequired value={email} onChange={set_email} />
            <TextInput label="Password" type="password" autoComplete="current-password" isRequired value={password} onChange={set_password} />
            {error && <Banner status="error" title={error} />}
            <Button type="submit" variant="primary" label="Sign in" isLoading={busy} />
            <Text type="supporting" color="secondary">
              Demo account: {roles.find((r) => r.role === role)!.demo}
            </Text>
          </VStack>
        </form>
      </Card>
    </Center>
  );
}
