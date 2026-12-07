/*
 * Copyright (c) 2014-2026 Bjoern Kimminich & the OWASP Juice Shop contributors.
 * SPDX-License-Identifier: MIT
 */

import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing'
import { provideHttpClient } from '@angular/common/http'
import { TestBed } from '@angular/core/testing'

import { environment } from '../../environments/environment'
import { AiAssistantService } from './ai-assistant.service'

describe('AiAssistantService', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [AiAssistantService, provideHttpClient(), provideHttpClientTesting()]
    })
  })

  it('sends a product question to the FastAPI assistant', () => {
    const service = TestBed.inject(AiAssistantService)
    const httpMock = TestBed.inject(HttpTestingController)
    const expectedResponse = { answer: 'Apple Juice is available.', products: [], answerable: true }
    let response: typeof expectedResponse | undefined

    service.ask('Tell me about Apple Juice.').subscribe((result) => { response = result })

    const request = httpMock.expectOne(`${environment.assistantApiUrl}/api/assistant`)
    expect(request.request.method).toBe('POST')
    expect(request.request.body).toEqual({ question: 'Tell me about Apple Juice.' })
    request.flush(expectedResponse)
    expect(response).toEqual(expectedResponse)
    httpMock.verify()
  })
})
