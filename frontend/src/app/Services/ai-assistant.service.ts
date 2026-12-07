/*
 * Copyright (c) 2014-2026 Bjoern Kimminich & the OWASP Juice Shop contributors.
 * SPDX-License-Identifier: MIT
 */

import { Injectable, inject } from '@angular/core'
import { HttpClient } from '@angular/common/http'
import { Observable } from 'rxjs'
import { environment } from '../../environments/environment'

export interface AssistantProduct {
  id: number
  name: string
  description: string
  price: string
  deluxePrice: string
}

export interface AssistantResponse {
  answer: string
  products: AssistantProduct[]
  answerable: boolean
}

@Injectable({
  providedIn: 'root'
})
export class AiAssistantService {
  private readonly http = inject(HttpClient)
  private readonly endpoint = `${environment.assistantApiUrl}/api/assistant`

  ask (question: string): Observable<AssistantResponse> {
    return this.http.post<AssistantResponse>(this.endpoint, { question })
  }
}
