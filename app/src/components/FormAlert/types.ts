export type FormAlertTone = "error" | "busy";

export type FormAlertProps = {
  tone: FormAlertTone;
  message: string;
};
