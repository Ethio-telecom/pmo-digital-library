import { Global, Module, type Provider } from "@nestjs/common"
import { createStorage, STORAGE } from "./storage.js"

const storageProvider: Provider = {
  provide: STORAGE,
  useFactory: createStorage,
}

/** Provides the object-storage port globally so any feature module can inject it. */
@Global()
@Module({
  providers: [storageProvider],
  exports: [STORAGE],
})
export class StorageModule {}
