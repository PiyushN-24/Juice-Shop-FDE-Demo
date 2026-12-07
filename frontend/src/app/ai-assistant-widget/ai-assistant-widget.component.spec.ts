/*
 * Copyright (c) 2014-2026 Bjoern Kimminich & the OWASP Juice Shop contributors.
 * SPDX-License-Identifier: MIT
 */

import { type ComponentFixture, TestBed } from '@angular/core/testing'
import { provideHttpClient } from '@angular/common/http'
import { provideHttpClientTesting } from '@angular/common/http/testing'
import { of, throwError } from 'rxjs'

import { AiAssistantService } from '../Services/ai-assistant.service'
import { AiAssistantWidgetComponent } from './ai-assistant-widget.component'

describe('AiAssistantWidgetComponent', () => {
  let component: AiAssistantWidgetComponent
  let fixture: ComponentFixture<AiAssistantWidgetComponent>
  let assistantService: AiAssistantService

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [AiAssistantWidgetComponent],
      providers: [AiAssistantService, provideHttpClient(), provideHttpClientTesting()]
    }).compileComponents()

    fixture = TestBed.createComponent(AiAssistantWidgetComponent)
    component = fixture.componentInstance
    assistantService = TestBed.inject(AiAssistantService)
    fixture.detectChanges()
  })

  it('opens the widget when the launcher is clicked', () => {
    fixture.nativeElement.querySelector('.assistant-launcher').click()
    fixture.detectChanges()

    expect(fixture.nativeElement.querySelector('.assistant-panel')).toBeTruthy()
  })

  it('sends a question and displays the returned product and prices', () => {
    component.toggle()
    fixture.detectChanges()
    vi.spyOn(assistantService, 'ask').mockReturnValue(of({
      answer: 'Apple Juice is in the catalog.',
      products: [{
        id: 1,
        name: 'Apple Juice',
        description: 'A bottle of fresh apple juice.',
        price: '1.99',
        deluxePrice: '1.49'
      }],
      answerable: true
    }))
    component.question.set('  What does Apple Juice cost?  ')
    component.send()
    fixture.detectChanges()

    expect(assistantService.ask).toHaveBeenCalledWith('What does Apple Juice cost?')
    expect(fixture.nativeElement.textContent).toContain('Apple Juice')
    expect(fixture.nativeElement.textContent).toContain('1.99')
    expect(fixture.nativeElement.textContent).toContain('1.49')
  })

  it('shows an error when the assistant API is unavailable', () => {
    component.toggle()
    fixture.detectChanges()
    vi.spyOn(assistantService, 'ask').mockReturnValue(throwError(() => new Error('offline')))
    component.question.set('How much is Apple Juice?')
    component.send()
    fixture.detectChanges()

    expect(fixture.nativeElement.textContent).toContain('The assistant is unavailable')
  })

  it('does not send an empty question', () => {
    const askSpy = vi.spyOn(assistantService, 'ask')
    component.question.set('  ')
    component.send()

    expect(askSpy).not.toHaveBeenCalled()
  })
})
