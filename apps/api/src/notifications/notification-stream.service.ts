import { Injectable, type MessageEvent } from "@nestjs/common"
import { Observable } from "rxjs"

@Injectable()
export class NotificationStreamService {
  private readonly listeners = new Map<
    string,
    Set<(event: MessageEvent) => void>
  >()

  stream(userId: string) {
    return new Observable<MessageEvent>((subscriber) => {
      const listener = (event: MessageEvent) => subscriber.next(event)
      const listeners = this.listeners.get(userId) ?? new Set()
      listeners.add(listener)
      this.listeners.set(userId, listeners)
      return () => {
        listeners.delete(listener)
        if (listeners.size === 0) this.listeners.delete(userId)
      }
    })
  }

  publish(userId: string, type: string, data: object) {
    for (const listener of this.listeners.get(userId) ?? []) {
      listener({ type, data })
    }
  }
}
