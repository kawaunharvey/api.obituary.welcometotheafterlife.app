import { Controller, Get } from "@nestjs/common";

@Controller()
export class AppController {
  @Get("health")
  getHealth() {
    return { status: "ok", timestamp: new Date().toISOString() };
  }

  // @Get("health/billing-service")
  // getBillingServiceConnection() {
  //   return { status: "connected", timestamp: new Date().toISOString() };
  // }
}
