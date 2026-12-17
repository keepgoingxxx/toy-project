import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Field,
  FieldDescription,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";

// Placeholder only: the key is not stored or sent anywhere yet.
// The input has no `name` and sits outside any <form>, so nothing is submitted.
export function ApiKeyForm() {
  return (
    <Card className="w-full max-w-md">
      <CardHeader>
        <CardTitle>Gemini API 키</CardTitle>
        <CardDescription>
          내 키를 넣어 두면 영상을 추가할 때 그 키로 전사할 예정이에요.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <FieldGroup>
          <Field>
            <FieldLabel htmlFor="gemini_api_key">API 키</FieldLabel>
            <Input
              id="gemini_api_key"
              type="password"
              placeholder="AIza..."
              autoComplete="off"
              spellCheck={false}
            />
            <FieldDescription>
              아직 저장되지 않아요. 곧 내 키로 영상을 추가할 수 있게 할
              예정이에요.
            </FieldDescription>
          </Field>
          <Field>
            <Button type="button" disabled>
              저장 (준비 중)
            </Button>
          </Field>
        </FieldGroup>
      </CardContent>
    </Card>
  );
}
